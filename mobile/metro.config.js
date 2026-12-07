const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const undoRedoPackage = path.resolve(__dirname, '../packages/undo-redo');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @stories/undo-redo is linked from ../packages, outside this project, so Metro has to watch it,
 * and its `react` import has to resolve to this app's copy.
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  watchFolders: [undoRedoPackage],
  resolver: { nodeModulesPaths: [path.resolve(__dirname, 'node_modules')] },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
