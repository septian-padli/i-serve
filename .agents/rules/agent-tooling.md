# Project agent tooling

Use these project tools in every session:

- **RTK**: follow `antigravity-rtk-rules.md` in this directory. Prefix shell commands with `rtk` unless raw output is required for debugging (`rtk proxy <cmd>`).
- **Caveman**: load the `caveman` skill from `.agents/skills/caveman/SKILL.md` when terse caveman chat mode is requested or active. Keep code, comments, commits and docs normal.
- **Ponytail**: load the `ponytail` skill from `.agents/skills/ponytail/SKILL.md` for coding tasks. Prefer the smallest change that fully solves the task.
- **CodeGraph**: the project index lives in `.codegraph/`. Use `codegraph_explore` (MCP) or `codegraph explore "<question>"` before grep/find when locating or understanding code.
