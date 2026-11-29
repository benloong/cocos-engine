import { readFileSync } from 'fs';
import { resolve } from 'path';

test('Native instantiate fallback matches the unchanged shared implementation', () => {
    const directory = resolve(__dirname, '../../cocos/serialization');
    expect(readFileSync(resolve(directory, 'instantiate.legacy.ts')))
        .toEqual(readFileSync(resolve(directory, 'instantiate.ts')));
});
