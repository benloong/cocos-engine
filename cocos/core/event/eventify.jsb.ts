/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Eventify as LegacyEventify } from './eventify.legacy';
export type { IEventified } from './eventify.legacy';

declare const jsb: any;
export const Eventify: typeof LegacyEventify = jsb.Eventify ?? LegacyEventify;
