import { describe, expect, test } from 'bun:test';
import type { BannerPublicList } from '@/contracts/dto';
import { bannerAccessRequest } from './use-banners';

describe('banner access request', () => {
  test('requests exactly the rendered banner identities', () => {
    const data = {
      items: [
        { id: '01900000-0000-7000-8000-000000000001' },
        { id: '01900000-0000-7000-8000-000000000002' },
      ],
    } as unknown as BannerPublicList;
    expect(bannerAccessRequest(data)).toEqual({
      bannerIds: [
        '01900000-0000-7000-8000-000000000001',
        '01900000-0000-7000-8000-000000000002',
      ],
    });
    expect(
      bannerAccessRequest({ items: [] } as unknown as BannerPublicList),
    ).toEqual({
      bannerIds: [],
    });
  });
});
