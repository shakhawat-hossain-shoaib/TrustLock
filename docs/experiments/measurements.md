# QBFT measurements

![Throughput and receipt latency](benchmark.svg)

## Account permissioning

Each percentage is the change in elapsed time when enabling account permissioning. Positive values indicate a longer run.

| Validators | 10 tx | 50 tx | 100 tx | 500 tx |
|---|---:|---:|---:|---:|
| 4 | -0.6% | -1.5% | -3.7% | -0.2% |
| 7 | +0.9% | -7.2% | -0.8% | -0.1% |

## Workloads

| Validators · accounts | Tx | Time (s) | Tx/s | Median (s) | p95 (s) | CPU % | MiB |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 nodes · off | 10 | 2.062 | 4.85 | 2.03 | 2.034 | 69.54 | 1684.0 |
| 4 nodes · off | 50 | 2.145 | 23.31 | 1.98 | 2.031 | 133.68 | 1783.2 |
| 4 nodes · off | 100 | 2.382 | 41.98 | 2.127 | 2.144 | 101.44 | 1799.4 |
| 4 nodes · off | 500 | 10.203 | 49.01 | 1.848 | 2.062 | 154.35 | 1864.6 |
| 4 nodes · on | 10 | 2.049 | 4.88 | 2.023 | 2.032 | 99.73 | 1703.4 |
| 4 nodes · on | 50 | 2.113 | 23.66 | 1.968 | 2.001 | 156.4 | 1761.6 |
| 4 nodes · on | 100 | 2.294 | 43.6 | 2.057 | 2.105 | 122.59 | 1829.7 |
| 4 nodes · on | 500 | 10.184 | 49.09 | 1.849 | 2.042 | 163.78 | 1878.1 |
| 7 nodes · off | 10 | 2.047 | 4.88 | 2.02 | 2.029 | 177.46 | 2798.8 |
| 7 nodes · off | 50 | 2.316 | 21.59 | 2.156 | 2.212 | 100.89 | 2823.8 |
| 7 nodes · off | 100 | 2.295 | 43.57 | 2.013 | 2.055 | 284.36 | 2860.0 |
| 7 nodes · off | 500 | 10.289 | 48.59 | 1.784 | 2.141 | 172.35 | 2917.7 |
| 7 nodes · on | 10 | 2.065 | 4.84 | 2.031 | 2.044 | 170.41 | 2896.8 |
| 7 nodes · on | 50 | 2.149 | 23.26 | 2.004 | 2.049 | 274.92 | 2911.4 |
| 7 nodes · on | 100 | 2.276 | 43.93 | 1.995 | 2.071 | 295.47 | 3001.4 |
| 7 nodes · on | 500 | 10.28 | 48.64 | 1.789 | 2.127 | 115.83 | 2980.3 |

## Single validator restart

| Validators · accounts | Target block | RPC ready (s) | Matching block (s) |
|---|---:|---:|---:|
| 4 nodes · off | 20 | 2.24 | 7.25 |
| 4 nodes · on | 40 | 2.21 | 6.1 |
| 7 nodes · off | 20 | 2.23 | 4.12 |
| 7 nodes · on | 40 | 2.23 | 4.1 |

[Method and limitations](benchmark.md) · [Measured data](benchmark.json)
