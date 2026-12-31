// 0.5.0 起素材根目录映射由插件 SDK 提供；主程序转导出，保证与插件共用同一份实现。
// 说明：历史版本里插件直接 import 主仓 src/asset-roots.mjs，SDK 保持同样的函数名。
export * from 'xiaoyu-bot-plugin-sdk/asset-roots';
