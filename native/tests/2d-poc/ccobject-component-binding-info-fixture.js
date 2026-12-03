ccObjectLifecycleCaseNames = () => ['component-binding-info'];

runCCObjectLifecycleCase = function (cc, name) {
    const owner = jsb.Node;
    const descriptor = Object.getOwnPropertyDescriptor(owner, '_componentBindingInfo');
    if (!descriptor) return { case: name, status: 'observed', states: { available: false } };

    const read = descriptor.value;
    class User extends cc.Component {}
    const user = new User();
    const sprite = new cc.Sprite();
    const userInfo = read(user);
    const spriteInfo = read(sprite);
    const fields = Object.keys(spriteInfo).sort();
    const sentinel = Symbol('binding info getter');
    let failed = false;
    Object.defineProperty(owner, '_componentBindingInfo', { ...descriptor, value() { throw sentinel; } });
    try { new User(); } catch (error) { failed = error === sentinel; }
    finally { Object.defineProperty(owner, '_componentBindingInfo', descriptor); }
    const retry = new User();
    return { case: name, status: 'observed', states: {
        available: true, descriptor: [read.name, read.length, descriptor.enumerable, descriptor.writable, descriptor.configurable],
        invalid: read(null) === undefined && read({}) === undefined,
        userKeys: Object.keys(userInfo), userId: userInfo.id === user.uuid,
        spriteId: spriteInfo.id === sprite.uuid, fields, entity: spriteInfo.entity === read(sprite).entity,
        fresh: spriteInfo !== read(sprite), failed, retry: retry.uuid !== user.uuid && read(retry).id === retry.uuid,
    } };
};
