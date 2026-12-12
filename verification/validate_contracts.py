#!/usr/bin/env python3
"""Offline source registry, bundle, reference, structural OpenAPI and fixture checks."""
from pathlib import Path
import argparse, copy, json, re, sys
import yaml
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource
P=Path(__file__).resolve().parents[1]; D=P/'docs'; C=D/'contracts'
class StrictLoader(yaml.SafeLoader): pass
def mapping(loader,node):
    out={}
    for k,v in node.value:
        key=loader.construct_object(k,deep=True)
        if key in out: raise ValueError(f'Duplicate YAML key: {key}')
        out[key]=loader.construct_object(v,deep=True)
    return out
StrictLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG,mapping)
def read(p):return yaml.load(p.read_text(),Loader=StrictLoader)
def pointer(o,p):
    if not p:return o
    for part in p.lstrip('/').split('/'):o=o[part.replace('~1','/').replace('~0','~')]
    return o
def walk(x):
    if isinstance(x,dict):
        yield x
        for v in x.values():yield from walk(v)
    elif isinstance(x,list):
        for v in x:yield from walk(v)
regmap=read(C/'schema-registry.json')['schemas']; schemas={k:read(C/v) for k,v in regmap.items()}; assert len(schemas)==len(list(C.glob('common/*.schema.json')))+len(list(C.glob('schemas/**/*.schema.json')))
for k,s in schemas.items():
    assert s['$id']==k;Draft202012Validator.check_schema(s)
    for node in walk(s):
        if '$ref'in node:assert node['$ref'] in schemas,(k,node['$ref'])
registry=Registry().with_resources((k,Resource.from_contents(s)) for k,s in schemas.items()); checker=FormatChecker()
root=read(D/'api-spec.yaml'); bundle=copy.deepcopy(root); bundle['paths']={}
by_file={(C/v).resolve():k for k,v in regmap.items()}
response_file=(C/'responses/problem.yaml').resolve()
def rewrite(o,current):
    if isinstance(o,list):return [rewrite(v,current) for v in o]
    if not isinstance(o,dict):return o
    x={k:rewrite(v,current) for k,v in o.items()}
    if '$ref' in x:
        r=x['$ref']
        if r in schemas:x['$ref']='#/components/schemas/'+r.split(':')[-1]
        elif not r.startswith('#'):
            f,_,fragment=r.partition('#'); target=(current.parent/f).resolve()
            if target in by_file:
                assert not fragment;x['$ref']='#/components/schemas/'+by_file[target].split(':')[-1]
            elif target==response_file:
                assert not fragment;x['$ref']='#/components/responses/Problem'
            else:raise ValueError(f'Unknown external reference: {r} from {current}')
    return x
bundle['components']['schemas']={k.split(':')[-1]:rewrite({a:b for a,b in s.items() if a not in ['$schema','$id']},C/regmap[k]) for k,s in schemas.items()}
bundle['components']['responses']={'Problem':rewrite(read(response_file),response_file)}
for path,item in root['paths'].items():
    f,_,frag=item['$ref'].partition('#');file=(D/f).resolve();obj=pointer(read(file),frag)
    bundle['paths'][path]=rewrite(obj,file)
# Every modular path referenced, even if group files contain more operations.
actual={path for f in (C/'paths').glob('*.yaml') for path in read(f)['paths']};assert actual==set(root['paths'])
# Canonical rebuild. Verify exact semantic equality, not YAML formatting.
out=C/'generated/openapi.bundle.yaml'
if '--write-bundle' in sys.argv:out.write_text(yaml.safe_dump(bundle,sort_keys=False,allow_unicode=True,width=110))
assert read(out)==bundle,'Generated bundle drift; run --write-bundle'
refs=0
for node in walk(bundle):
    if '$ref' in node:
        assert node['$ref'].startswith('#/');pointer(bundle,node['$ref'][1:]);refs+=1
ops={};paths=set();gates=set();reqs=set();tables=set()
for path,methods in bundle['paths'].items():
    normalized=re.sub(r'\{[^}]+\}','{}',path);assert normalized not in paths, path;paths.add(normalized)
    for method,d in methods.items():
        assert method in ['get','post','put','patch','delete'];oid=d['operationId'];assert oid not in ops;ops[oid]=(method,path,d)
        pars=d.get('parameters',[]); pairs=[(p['in'],p['name']) for p in pars];assert len(pairs)==len(set(pairs)),oid
        assert set(re.findall(r'\{([^}]+)\}',path))=={p['name'] for p in pars if p['in']=='path'},oid
        assert all(p['required'] for p in pars if p['in']=='path'),oid
        assert (d['security']==[])==(d['x-access']=='public'),oid
        assert len([s for s in d['responses'] if s.startswith('2')])==1,oid
        for code,resp in d['responses'].items():
            if code.startswith(('4','5')):assert resp['$ref']=='#/components/responses/Problem',oid
            if code=='204':assert 'content' not in resp,oid
        if d['x-concurrency']=='if-match':assert ('header','If-Match') in pairs and {'412','428'}<=set(d['responses']),oid
        if d['x-idempotency']=='required':assert ('header','Idempotency-Key') in pairs,oid
        reqs.update(d['x-requirements']);gates.update(d['x-open-dependencies']);tables.update(d['x-database-tables'])
assert all(re.fullmatch(r'O-(0[1-9]|1[0-3])',g) for g in gates)
# Realtime/auth schema resolution and event coverage.
rt=read(C/'realtime/conversation.yaml');auth=read(C/'auth-managed.yaml')
for side in ['client','server']:
    schema=read((C/'realtime'/rt['transport']['controls'][side+'_schema']).resolve())
    event_types={schemas[v['$ref']]['properties']['type']['const'] for v in schema['oneOf']}
    assert event_types==set(rt['transport']['controls'][side+'_messages']),side
# Structural fixtures
counts={True:0,False:0};fixture_schemas=set()
for f in sorted((C/'fixtures').glob('*/*.json')):
    case=read(f);sid=case['schemaId'];v=Draft202012Validator(schemas[sid],registry=registry,format_checker=checker);errs=list(v.iter_errors(case['data']));actual=not errs
    assert actual==case['expectedValid'],f'{f.name}: expected {case["expectedValid"]}; {[e.message for e in errs]}'
    assert actual==(f.parent.name=='valid');counts[actual]+=1;fixture_schemas.add(sid)
# Independent parser if installed; no claim of full OpenAPI standards validator.
try:
    from fastapi.openapi.models import OpenAPI
except ImportError:
    model='SKIPPED (FastAPI not installed)'
else:
    OpenAPI.model_validate(bundle);model='PASS (FastAPI OpenAPI Pydantic object model)'
# Requirement map must include every baseline ID; operation references must resolve.
trace=read(P/'verification/traceability.yaml'); expected={f'FR-{m}{n:02d}' for m,c in [(1,7),(2,10),(3,7),(4,5),(5,6),(6,9)] for n in range(1,c+1)}|{f'BR-{i:03d}' for i in range(1,7)}|{f'NFR-{i:03d}' for i in range(1,8)}
assert set(trace)==expected
for k,row in trace.items():
    assert all(x in ops for x in row['operations']),k
    assert set(row['operations'])=={oid for oid,(_,_,d) in ops.items() if k in d['x-requirements']},k
    assert row['operations'] or row['other_contracts'],k
print(f'PASS canonical schemas: {len(schemas)}; resolved bundle refs: {refs}; HTTP paths: {len(paths)}; operations: {len(ops)}; valid fixtures: {counts[True]}; invalid fixtures: {counts[False]}; fixture schema roots: {len(fixture_schemas)}; requirement IDs: {len(trace)}; referenced DB tables: {len(tables)}; WS event types: {len(rt["transport"]["controls"]["client_messages"])+len(rt["transport"]["controls"]["server_messages"])}; {model}')
