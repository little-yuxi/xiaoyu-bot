// Windows 自带的 bsdtar 3.8 会把 UTF-8 中文文件名当成空路径，导致解压失败；
// 显式指定 hdrcharset=UTF-8 后即可正常解压。GNU tar 不需要这个参数。
//
// 但 bsdtar 还会按系统 ANSI 代码页（中文 Windows 是 GBK）转换文件名，
// 「•」（U+2022）这类 GBK 里没有的字会被转成空路径、整条跳过（tar 退出码 1）。
// 所以 Windows 上解压改走纯 JS 的 modern-tar，文件名直接按 UTF-8 落盘。
import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { unpackTar } from 'modern-tar/fs';

export function tarExtractArgs(archive, dest, platform = process.platform) {
  const args = ['-xzf', archive, '-C', dest];
  return platform === 'win32' ? ['--options', 'hdrcharset=UTF-8', ...args] : args;
}

export function extractTarGz(archive, dest) {
  return pipeline(createReadStream(archive), createGunzip(), unpackTar(dest));
}
