# Optional Prometheus and Grafana

Start the [packaged workspace](compose.md) on Linux first. From the repository root run the following commands.

```sh
docker compose -f monitoring/compose.yaml up -d
docker compose -f monitoring/compose.yaml exec -T prometheus promtool check config /etc/prometheus/prometheus.yml
```

Open the [network dashboard](http://127.0.0.1:3030/d/trustlock/trustlock-c2b7-network-health). Allow a minute for the first chart samples. The [scrape target](http://127.0.0.1:9090/targets) should be up. Inspect the [exported metrics](http://127.0.0.1:9108/metrics) to troubleshoot missing series. If the app uses another port, set APP_PORT before starting the monitoring project.

The exporter reads the public nodes, stats and blocks endpoints every 15 seconds when scraped. It has no wallet, evidence, database or Docker mounts. All three services use Linux host networking and listen on loopback. Grafana allows anonymous viewing. Other local users can read these metrics. Keep the ports private.

## Interpreting the panels

- Required quorum comes from current validator membership. Reachable nodes can include observers. Use the [network CLI](network-setup.md) to verify membership and matching ledger hashes.
- Head age uses the timestamp of the latest sampled block. It includes scrape delay. Throughput counts transactions since the oldest of up to eleven sampled blocks, divided by elapsed block time.
- Indexer lag compares the RPC height with the stored checkpoint. A missing checkpoint produces no value. API availability shows each endpoint separately so a failed read is distinguishable from zero activity.

[Local alerts](http://127.0.0.1:9090/alerts) cover missing metrics, an unreachable node, a sampled head older than 30 seconds and an indexer more than ten blocks behind. The first three conditions must persist for one minute and the last for two minutes. Alerts are visible in Prometheus. No external notifications are configured.

Stop monitoring with `docker compose -f monitoring/compose.yaml stop`. The monitoring project keeps its own volumes. Run `node monitoring/metrics.test.mjs` to check the exporter calculations without a running lab.
