# YuCabin as a DSH plugin

This package is also a DeepSeek Harness bundle. Installing it adds a host plugin
that starts a local YuCabin process, waits until `/healthz` answers, and stops the
process when the plugin is unloaded.

## Use

```sh
dsh plugin --profile web add github:little-yuxi/yucabin
```

Then open the YuCabin console at `http://127.0.0.1:8730/console/`. The first
administrator token is stored in `data/admin-token` under the YuCabin directory
unless `YUCABIN_ADMIN_TOKEN` is set.

If another YuCabin process is already healthy on the configured address and port,
the plugin does not start a second one. In both cases the plugin does not touch
the console's data files directly.

## Configuration

The plugin accepts these fields in its DSH plugin row configuration:

| Field | Default | Meaning |
|---|---|---|
| `yucabinDir` | this package directory | Directory containing `src/cli.mjs` |
| `host` | `YUCABIN_HOST` or `127.0.0.1` | Address the YuCabin HTTP server listens on |
| `port` | `YUCABIN_PORT` or `8730` | Console/API port |
| `dataDir` | `YUCABIN_DATA_DIR` or `data/` | YuCabin data directory |
| `configPath` | `YUCABIN_CONFIG` or `config.json` | YuCabin configuration file |
| `autoStart` | `true` | Set to `false` to disable automatic process start |
| `inheritStdio` | `false` | Pipe the child's stdout/stderr into the DSH process |
| `waitMs` | `20000` | How long to wait for `/healthz` |

Secrets such as `YUCABIN_ADMIN_TOKEN` should be supplied through the environment,
not committed to a repository or pasted into a shared config file.

## Limitations

- The plugin manages one local process. If you use a remote YuCabin server, run
  that server separately and point your browser at it; this plugin does not proxy
  remote traffic.
- Port conflicts are reported as a warning and do not prevent DSH from loading.
- YuCabin itself is licensed under Apache-2.0. Installing this plugin runs
  YuCabin's source on your machine with your permissions.
