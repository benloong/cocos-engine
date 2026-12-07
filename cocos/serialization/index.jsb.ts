/*
 Copyright (c) 2018-2023 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights to
 use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 of the Software, and to permit persons to whom the Software is furnished to do so,
 subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
*/

import { Prefab } from '../scene-graph/prefab/prefab';
import { cclegacy } from '../core/global-exports';
import { deserialize as deserializeObjects, prepareNativeSerializedGraph } from './deserialize.jsb';
import { nativeComponentAPI } from '../scene-graph/component.jsb';
import parser from '../asset/asset-manager/parser';
declare const jsb: any;
export { Details } from './deserialize';
export { instantiate } from './instantiate';

export const deserialize = deserializeObjects;
cclegacy.deserialize = deserialize;

if (nativeComponentAPI) {
    const parse = parser.parseImport;
    const parseImport: typeof parse = function (file, options, done) {
        let asset: Parameters<typeof done>[1];
        try {
            cclegacy.Node._withComponentRestore(() => {
                prepareNativeSerializedGraph(file);
                parse.call(this, file, options, (error, value) => {
                    if (error) throw error;
                    asset = value;
                });
            });
        } catch (error) {
            done(error as Error, null);
            return;
        }
        done(null, asset);
    };
    parser.parseImport = parseImport;
    parser.register({ import: parseImport, '.ccon': parseImport, '.cconb': parseImport });
}

if (nativeComponentAPI && Prefab !== jsb.Prefab) {
    const onLoaded = Prefab.prototype.onLoaded;
    Prefab.prototype.onLoaded = function () {
        onLoaded.call(this);
        // The asset-manager entry has now applied dependencies and nested overrides.
        this.data.walk((node) => { void node.components; });
    };
}
