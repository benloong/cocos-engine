/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import './deprecated';
import './splash-screen';

import { installNativeDirector } from './director.jsb';

installNativeDirector();

export { Director, DirectorEvent, director } from './director.jsb';
export * from './game.jsb';
