#!/usr/bin/env bash
set -Eeuo pipefail

# 小鱼机器人 Linux 一键安装 / 升级脚本
# 用法：
#   curl -fsSL https://raw.githubusercontent.com/little-yuxi/xiaoyu-bot/main/scripts/install-vps.sh | sudo bash
# 可选环境变量：
#   XIAOYU_BOT_HOME=/opt/xiaoyu-bot
#   XIAOYU_BOT_PORT=8730
#   XIAOYU_BOT_HOST=0.0.0.0
#   XIAOYU_BOT_MANIFEST_URL=https://github.com/little-yuxi/xiaoyu-bot/releases/latest/download/update.json
#   XIAOYU_BOT_GITHUB_MIRROR=https://gh-proxy.com  （设为 off 可关闭镜像回退）
#   XIAOYU_BOT_NODE_VERSION=22.14.0
#   XIAOYU_BOT_NO_SERVICE=1  （仅解压安装，不注册 systemd，用于测试/特殊环境）

REPO_SLUG="${XIAOYU_BOT_REPO:-little-yuxi/xiaoyu-bot}"
MANIFEST_URL="${XIAOYU_BOT_MANIFEST_URL:-https://github.com/${REPO_SLUG}/releases/latest/download/update.json}"
INSTALL_DIR="${XIAOYU_BOT_HOME:-/opt/xiaoyu-bot}"
NODE_VERSION="${XIAOYU_BOT_NODE_VERSION:-22.14.0}"
GITHUB_MIRROR="${XIAOYU_BOT_GITHUB_MIRROR-https://gh-proxy.com}"
NO_SERVICE="${XIAOYU_BOT_NO_SERVICE:-0}"
SERVICE_NAME="xiaoyu-bot"
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/xiaoyu-bot-install.XXXXXX")"
cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT
trap 'printf "\n[小鱼机器人] 安装中断（第 %s 行）\n" "$LINENO" >&2' ERR

log() { printf '\n[小鱼机器人] %s\n' "$*"; }
warn() { printf '[小鱼机器人] 注意：%s\n' "$*" >&2; }
die() { printf '[小鱼机器人] 失败：%s\n' "$*" >&2; exit 1; }

if [ "$(id -u)" -ne 0 ] && [ "$NO_SERVICE" != "1" ]; then
  die "VPS 一键安装需要用 root 运行：curl -fsSL ... | sudo bash"
fi
case "$INSTALL_DIR" in
  *[[:space:]]*) die "安装目录不能包含空格：$INSTALL_DIR" ;;
esac

if [ "$NO_SERVICE" != "1" ]; then
  command -v systemctl >/dev/null 2>&1 || die "未找到 systemctl，当前系统可能不支持 systemd；请使用支持 systemd 的 Linux VPS"
  [ -d /run/systemd/system ] || die "systemd 未运行，无法注册后台服务"
fi

ensure_tools() {
  local missing=() cmd
  for cmd in curl tar gzip sha256sum; do
    command -v "$cmd" >/dev/null 2>&1 || missing+=("$cmd")
  done
  if [ "${#missing[@]}" -eq 0 ]; then
    return
  fi
  command -v apt-get >/dev/null 2>&1 || die "缺少 ${missing[*]}，且没有 apt-get，请先手动安装"
  log "安装基础工具：${missing[*]}"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y -qq || true
  apt-get install -y -qq --no-install-recommends "${missing[@]}"
}
ensure_tools

download_to() { # url destination
  local url="$1" dest="$2" u
  case "$url" in
    file://*)
      cp "${url#file://}" "$dest"
      return 0
      ;;
    /*)
      cp "$url" "$dest"
      return 0
      ;;
  esac
  local -a urls=("$url")
  if [[ "$url" == https://github.com/* ]] && [ -n "$GITHUB_MIRROR" ] && [ "$GITHUB_MIRROR" != "off" ]; then
    urls+=("${GITHUB_MIRROR%/}/$url")
  fi
  for u in "${urls[@]}"; do
    if curl -fL --retry 3 --connect-timeout 15 --max-time 600 -sS -o "$dest" "$u"; then
      return 0
    fi
    warn "下载失败，尝试下一个地址：$u"
  done
  return 1
}

node_ok() {
  "$1" -e 'const v=process.versions.node.split(".").map(Number); process.exit(v[0]>22||(v[0]===22&&v[1]>=14)?0:1)' >/dev/null 2>&1
}

find_node() {
  local candidate
  if command -v node >/dev/null 2>&1; then
    candidate="$(command -v node)"
    if node_ok "$candidate"; then
      readlink -f "$candidate" 2>/dev/null || printf '%s' "$candidate"
      return 0
    fi
  fi
  for candidate in /opt/node22/bin/node /usr/local/bin/node /usr/bin/node; do
    if [ -x "$candidate" ] && node_ok "$candidate"; then
      readlink -f "$candidate" 2>/dev/null || printf '%s' "$candidate"
      return 0
    fi
  done
  return 1
}

download_node_file() { # relative dist path destination
  local rel="$1" dest="$2" base
  for base in "https://nodejs.org/dist" "https://npmmirror.com/mirrors/node"; do
    if curl -fL --retry 2 --connect-timeout 15 --max-time 300 -sS -o "$dest" "$base/v${NODE_VERSION}/${rel}"; then
      return 0
    fi
    warn "Node.js 下载失败，尝试镜像：$base"
  done
  return 1
}

install_node() {
  local arch node_arch file node_dir sums expected
  case "$(uname -m)" in
    x86_64|amd64) node_arch="x64" ;;
    aarch64|arm64) node_arch="arm64" ;;
    *) die "不支持的 CPU 架构：$(uname -m)，请手动安装 Node.js 22.14+" ;;
  esac
  file="node-v${NODE_VERSION}-linux-${node_arch}.tar.gz"
  log "未找到 Node.js 22.14+，下载 $file"
  download_node_file "$file" "$TMP_DIR/$file" || die "无法下载 Node.js（已尝试 nodejs.org 与 npmmirror）"
  download_node_file "SHASUMS256.txt" "$TMP_DIR/SHASUMS256.txt" || die "无法下载 Node.js 校验文件"
  expected="$(grep -E "[[:space:]]${file}\$" "$TMP_DIR/SHASUMS256.txt" | awk '{print $1}' | head -1 || true)"
  [ -n "$expected" ] || die "Node.js 校验文件中没有 $file"
  printf '%s  %s\n' "$expected" "$TMP_DIR/$file" | sha256sum -c - >/dev/null || die "Node.js 压缩包校验失败"
  node_dir="$TMP_DIR/node"
  mkdir -p "$node_dir"
  tar -xzf "$TMP_DIR/$file" -C "$node_dir" --strip-components=1
  rm -rf "$INSTALL_DIR/runtime/node"
  mkdir -p "$INSTALL_DIR/runtime"
  mv "$node_dir" "$INSTALL_DIR/runtime/node"
  NODE_BIN="$INSTALL_DIR/runtime/node/bin/node"
  node_ok "$NODE_BIN" || die "下载的 Node.js 不可用"
}

# 先判断目录状态，避免覆盖未知内容
IS_LEGACY=0
if [ -e "$INSTALL_DIR" ]; then
  if [ -L "$INSTALL_DIR/current" ]; then
    :
  elif [ -f "$INSTALL_DIR/package.json" ] && [ -d "$INSTALL_DIR/src" ]; then
    IS_LEGACY=1
  elif [ -z "$(ls -A "$INSTALL_DIR" 2>/dev/null)" ]; then
    :
  else
    die "安装目录 $INSTALL_DIR 已存在且不是小鱼机器人安装目录。请换一个 XIAOYU_BOT_HOME，或确认后手动清理。"
  fi
fi

mkdir -p "$INSTALL_DIR"
NODE_BIN="$(find_node || true)"
if [ -z "$NODE_BIN" ]; then
  install_node
fi
case "$NODE_BIN" in
  *[[:space:]]*) die "Node 路径包含空格：$NODE_BIN" ;;
esac

log "获取版本信息"
download_to "$MANIFEST_URL" "$TMP_DIR/update.json" || die "无法获取更新清单：$MANIFEST_URL"
mapfile -t META < <("$NODE_BIN" -e '
  const fs = require("fs");
  const path = require("path");
  const manifest = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const version = String(manifest.version || "");
  const sha = String(manifest.sha256 || "");
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) throw new Error("版本号不合法");
  if (!/^[0-9a-f]{64}$/i.test(sha)) throw new Error("sha256 不合法");
  if (!manifest.url) throw new Error("缺少下载地址");
  const base = process.argv[2];
  let url = String(manifest.url);
  if (!/^(https?:|file:)/.test(url) && !path.isAbsolute(url)) {
    if (/^https?:/.test(base)) url = new URL(url, base).href;
    else url = path.resolve(path.dirname(base.replace(/^file:\/\//, "")), url);
  }
  console.log(version);
  console.log(url);
  console.log(sha.toLowerCase());
' "$TMP_DIR/update.json" "$MANIFEST_URL") || die "更新清单格式不正确"
[ "${#META[@]}" -ge 3 ] || die "更新清单缺少必要字段"
VERSION="${META[0]}"
ARCHIVE_URL="${META[1]}"
SHA256="${META[2]}"

ARCHIVE="$TMP_DIR/xiaoyu-bot-${VERSION}.tar.gz"
log "下载 xiaoyu-bot ${VERSION}"
download_to "$ARCHIVE_URL" "$ARCHIVE" || die "下载发布包失败：$ARCHIVE_URL"
printf '%s  %s\n' "$SHA256" "$ARCHIVE" | sha256sum -c - >/dev/null || die "发布包 SHA-256 校验失败"
if tar -tzf "$ARCHIVE" | grep -Eq '(^/|(^|/)\.\.(/|$))'; then
  die "发布包包含不安全的路径"
fi

if [ "$IS_LEGACY" = "1" ]; then
  log "检测到旧版源码目录，先停止服务并备份旧文件（data / config.json / .env 保留）"
  if [ "$NO_SERVICE" != "1" ]; then
    systemctl stop "$SERVICE_NAME" >/dev/null 2>&1 || true
  fi
  BACKUP_DIR="$INSTALL_DIR/legacy-backup-$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$BACKUP_DIR"
  shopt -s dotglob nullglob
  for entry in "$INSTALL_DIR"/*; do
    name="$(basename "$entry")"
    case "$name" in
      data|config.json|.env|.env.local|releases|runtime|current|previous|legacy-backup-*) continue ;;
    esac
    mv "$entry" "$BACKUP_DIR/"
  done
  shopt -u dotglob nullglob
  log "旧文件已备份到 $BACKUP_DIR"
elif [ -L "$INSTALL_DIR/current" ] && [ "$NO_SERVICE" != "1" ]; then
  log "停止已有服务以便更新文件"
  systemctl stop "$SERVICE_NAME" >/dev/null 2>&1 || true
fi

mkdir -p "$INSTALL_DIR/releases" "$INSTALL_DIR/runtime" "$INSTALL_DIR/data"
chmod 700 "$INSTALL_DIR/data"
STAGE="$INSTALL_DIR/releases/.incoming-${VERSION}-$$"
rm -rf "$STAGE"
mkdir -p "$STAGE"
tar -xzf "$ARCHIVE" -C "$STAGE" --strip-components=1
"$NODE_BIN" -e 'const fs=require("fs");const p=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));if(p.version!==process.argv[2])process.exit(1)' "$STAGE/package.json" "$VERSION" || {
  rm -rf "$STAGE"
  die "发布包版本与清单不一致"
}

OLD_TARGET=""
if [ -L "$INSTALL_DIR/current" ]; then
  OLD_TARGET="$(readlink -f "$INSTALL_DIR/current" || true)"
fi
RELEASE_DIR="$INSTALL_DIR/releases/$VERSION"
if [ "$OLD_TARGET" = "$RELEASE_DIR" ]; then
  OLD_TARGET=""
fi
if [ -n "$OLD_TARGET" ] && [ -d "$OLD_TARGET" ]; then
  ln -sfn "releases/$(basename "$OLD_TARGET")" "$INSTALL_DIR/previous"
fi
rm -rf "$RELEASE_DIR"
mv "$STAGE" "$RELEASE_DIR"
ln -sfn "releases/$VERSION" "$INSTALL_DIR/current"

if [ ! -f "$INSTALL_DIR/config.json" ] && [ -f "$INSTALL_DIR/current/config.example.json" ]; then
  cp "$INSTALL_DIR/current/config.example.json" "$INSTALL_DIR/config.json"
  chmod 600 "$INSTALL_DIR/config.json"
fi
if [ ! -f "$INSTALL_DIR/.env" ]; then
  GENERATED_TOKEN="$("$NODE_BIN" -e 'process.stdout.write(require("crypto").randomBytes(24).toString("hex"))')"
  umask 077
  cat > "$INSTALL_DIR/.env" <<EOF
XIAOYU_BOT_HOST=${XIAOYU_BOT_HOST:-0.0.0.0}
XIAOYU_BOT_PORT=${XIAOYU_BOT_PORT:-8730}
XIAOYU_BOT_ADMIN_TOKEN=${XIAOYU_BOT_ADMIN_TOKEN:-$GENERATED_TOKEN}
EOF
  chmod 600 "$INSTALL_DIR/.env"
  umask 022
fi

read_env_value() {
  local key="$1" val
  val="$(grep -E "^${key}=" "$INSTALL_DIR/.env" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '\r"'"'" || true)"
  printf '%s' "$val"
}
EFFECTIVE_PORT="${XIAOYU_BOT_PORT:-$(read_env_value XIAOYU_BOT_PORT)}"
[ -n "$EFFECTIVE_PORT" ] || EFFECTIVE_PORT="8730"
EFFECTIVE_HOST="${XIAOYU_BOT_HOST:-$(read_env_value XIAOYU_BOT_HOST)}"
[ -n "$EFFECTIVE_HOST" ] || EFFECTIVE_HOST="0.0.0.0"
HEALTH_HOST="$EFFECTIVE_HOST"
case "$HEALTH_HOST" in 0.0.0.0|::|"[::]") HEALTH_HOST="127.0.0.1" ;; esac

if [ "$NO_SERVICE" = "1" ]; then
  log "安装完成（XIAOYU_BOT_NO_SERVICE=1，未注册 systemd）"
  printf '版本：%s\n目录：%s\n手动启动：%s %s/current/src/cli.mjs supervise（需要设置 XIAOYU_BOT_HOME=%s）\n' \
    "$VERSION" "$INSTALL_DIR" "$NODE_BIN" "$INSTALL_DIR" "$INSTALL_DIR"
else
  UNIT_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
  log "注册 systemd 服务：$UNIT_FILE"
  cat > "$UNIT_FILE" <<EOF
[Unit]
Description=Xiaoyu Bot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$INSTALL_DIR
Environment=XIAOYU_BOT_HOME=$INSTALL_DIR
ExecStart=$NODE_BIN $INSTALL_DIR/current/src/cli.mjs supervise
Restart=always
RestartSec=3
TimeoutStopSec=20

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable "$SERVICE_NAME" >/dev/null 2>&1 || true
  systemctl restart "$SERVICE_NAME"
  log "等待机器人启动"
  READY=0
  for _ in $(seq 1 30); do
    if curl -fsS --max-time 2 "http://${HEALTH_HOST}:${EFFECTIVE_PORT}/healthz" >/dev/null 2>&1; then
      READY=1
      break
    fi
    sleep 1
  done
  if [ "$READY" != "1" ]; then
    systemctl --no-pager -l status "$SERVICE_NAME" || true
    journalctl -u "$SERVICE_NAME" -n 40 --no-pager || true
    die "服务没有在规定时间内就绪，请查看上面的日志"
  fi
  if [ "$READY" = "1" ]; then
    if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
      ufw allow "${EFFECTIVE_PORT}/tcp" >/dev/null || warn "ufw 放行端口失败，请手动放行 TCP ${EFFECTIVE_PORT}"
    fi
    if command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
      firewall-cmd --permanent --add-port="${EFFECTIVE_PORT}/tcp" >/dev/null || true
      firewall-cmd --reload >/dev/null || true
    fi
  fi
fi

TOKEN=""
if [ -f "$INSTALL_DIR/data/admin-token" ]; then
  TOKEN="$(tr -d '\r\n' < "$INSTALL_DIR/data/admin-token")"
else
  TOKEN="$(read_env_value XIAOYU_BOT_ADMIN_TOKEN)"
fi
if [ "$EFFECTIVE_HOST" = "0.0.0.0" ] || [ "$EFFECTIVE_HOST" = "::" ]; then
  SHOW_HOST="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  [ -n "$SHOW_HOST" ] || SHOW_HOST="<服务器IP>"
else
  SHOW_HOST="$EFFECTIVE_HOST"
fi

log "小鱼机器人 ${VERSION} 准备好了"
printf '  控制台：http://%s:%s/console/\n' "$SHOW_HOST" "$EFFECTIVE_PORT"
[ -n "$TOKEN" ] && printf '  管理员令牌：%s\n' "$TOKEN"
printf '  数据目录：%s/data（升级不会改动它）\n' "$INSTALL_DIR"
printf '  后续更新：打开控制台 → 设置 → 软件更新 → 检查更新（一键完成下载、重启、失败回滚）\n'
printf '  云服务器请确认安全组已放行 TCP %s；公网使用建议给控制台套 HTTPS（当前为明文 HTTP）。\n' "$EFFECTIVE_PORT"
