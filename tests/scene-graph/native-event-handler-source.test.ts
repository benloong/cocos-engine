import { readFileSync } from 'fs';
import { resolve } from 'path';

test('Native EventHandler fallback matches the unchanged shared declaration', () => {
    const directory = resolve(__dirname, '../../cocos/scene-graph');
    expect(readFileSync(resolve(directory, 'component-event-handler.legacy.ts')))
        .toEqual(readFileSync(resolve(directory, 'component-event-handler.ts')));
});
