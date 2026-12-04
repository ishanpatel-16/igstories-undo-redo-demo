// Only Jest uses this: the apps compile the package's source with their own toolchains.
module.exports = {
  presets: [['@babel/preset-env', { targets: { node: 'current' } }], '@babel/preset-typescript'],
};
