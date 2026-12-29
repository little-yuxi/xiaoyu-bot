// Windows 自带的 bsdtar 3.8 会把 UTF-8 中文文件名当成空路径，导致解压失败；
// 显式指定 hdrcharset=UTF-8 后即可正常解压。GNU tar 不需要这个参数。
export function tarExtractArgs(archive, dest, platform = process.platform) {
  const args = ['-xzf', archive, '-C', dest];
  return platform === 'win32' ? ['--options', 'hdrcharset=UTF-8', ...args] : args;
}
