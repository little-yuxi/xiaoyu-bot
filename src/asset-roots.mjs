// 运行时把官方游戏的素材根目录指向数据目录里的按需素材包（而不是仓库内的 plugins/*/assets）。
// 插件在模块加载时读取这里的映射；没有装任何游戏素材包时返回各插件原来的 assets 目录，兼容旧版整包素材。
const roots = new Map();

export function setPluginAssetRoot(pluginId, dir) {
  roots.set(String(pluginId), dir);
}

export function clearPluginAssetRoots() {
  roots.clear();
}

export function pluginAssetRoot(pluginId, fallback) {
  return roots.get(String(pluginId)) || fallback;
}
