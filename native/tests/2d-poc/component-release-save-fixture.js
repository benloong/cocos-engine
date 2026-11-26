// Ordinary application save data, read through the same public component API on each cold launch.
function installReleaseSave(cc) {
    const files = jsb.fileUtils;
    const save = files.getWritablePath() + 'component-save.json';
    if (files.isFileExist(files.getWritablePath() + 'restart-pending')) return;
    cc.director.once(cc.DirectorEvent.AFTER_SCENE_LAUNCH, () => {
        const node = new cc.Node('Saved UI');
        node.active = false;
        cc.director.getScene().addChild(node);
        const opacity = node.addComponent(cc.UIOpacity);
        const previous = files.isFileExist(save) ? JSON.parse(files.getStringFromFile(save)) : null;
        if (previous) {
            opacity.opacity = previous.opacity;
            opacity.enabled = previous.enabled;
        }
        const snapshot = () => {
            const component = node.getComponent(cc.UIOpacity);
            return { opacity: component.opacity, enabled: component.enabled };
        };
        const restored = snapshot();
        opacity.opacity = (opacity.opacity + 1) % 256;
        opacity.enabled = !opacity.enabled;
        const saved = snapshot();
        if (!files.writeStringToFile(JSON.stringify(saved), save)) throw Error('Failed to persist the UI state');
        console.log('COMPONENT_RELEASE_SAVE ' + JSON.stringify({ previous, restored, saved }));
        node.destroy();
    });
}
