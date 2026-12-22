# 为什么同一份周报会差 10 件？

[打开交互示例](https://www.nexusagent.link/workflows?ref=zh-weekly#weekly) · [English](README.md)

假设每周要把销售明细汇总成图表。CSV 里有 12 行，每行 10 件。总数一定是 120 件吗？

1. 点击 **Check 12 rows**。最后一行和 A03 完全相同，去重后剩 11 行，共 110 件。A07 的地区为空，缺失数量为 1。
2. 勾选 **Change the last ID from A03 to A12**，再运行一次。只有明细编号变了。这次保留 12 行，共 120 件，地区缺失数量仍然为 1。
3. 展开 **See the CSV and MCP request** 查看数据，点击 **Copy MCP call** 复制请求。

NEXUS 比较解析后整行的字段。两笔真实交易即使数量和地区相同，也应保留各自的明细编号。若编号相同而其他字段不同，需要另行核对。

## 给智能体的示例

在支持 Streamable HTTP 的 MCP 客户端中连接 `https://www.nexusagent.link/mcp`。初始化后，用示例中的合成数据调用 `csv_report`，将 `compact` 设为 `true`。先检查 `verified`，再核对去重数量、数量合计和地区缺失数。检查失败就暂停制图。

在线工具只适用于可公开的样例，CSV 上限为 8,192 个 UTF-8 字节。请勿上传真实客户资料。若只需查重，可使用[本地工具](https://www.nexusagent.link/csv-deduplicator?ref=zh-weekly)，文件上限为 2 MiB。

还可以试试[每日简报](https://www.nexusagent.link/workflows?ref=zh-digest#briefing)。四条标题中有一条完全重复，另一条是修订版。调用 `clean` 后保留三条，修订版仍在。相同的标题未必代表同一篇文章，请保留来源链接并人工复核。
