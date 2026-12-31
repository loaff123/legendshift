# LegendShift

[Open LegendShift](https://loaff123.github.io/legendshift/) · [简体中文](#简体中文)

Michigan went from 174.8 to 178.0 people per square mile between 2010 and 2020. One shared map legend puts the two values in different classes. Move one break from 174.8 to 170.2 and they land in the same class, at a cost of just **0.004124%** more squared error.

LegendShift gives a map editor a way to check each apparent transition. Choose how many regions each class must contain **in each snapshot**. The solver finds a shared legend with the least pooled squared error, then finds the cheapest way to reverse each region’s change flag. Values stay fixed throughout.

## Try it offline

With Node 24, run this from the project directory. No packages or network needed.

```sh
node cli.mjs demo --csv
```

The first six fields for Michigan are `MI,1748,1780,2,3,1`. The last field gives the alternative upper bounds `cuts 771|1702|2906|6361`. The Census file uses tenths, so divide the cuts by 10 and the squared errors by 100 for the units shown on the maps. The last class contains everything above the last cut. Values exactly on a cut belong to the lower class.

In the browser, select **Show alternative**, then select GA. Reversing Georgia’s flag also reverses Michigan, South Carolina and Tennessee. Try **Tied example** to see two equally good legends disagree. Use Tab to reach either map and arrows to move through the input. The table buttons also select regions. CSV always describes the optimum with one independent alternative per row. No input is uploaded or saved automatically. Refresh starts over.

```sh
node cli.mjs examples/census.json
node cli.mjs tie
echo '{"classes":2,"minimum":1,"rows":[["AA",0,1],["BB",1,0],["CC",2,2]]}' | node cli.mjs -
```

JSON returns exact reduced fractions. In the last example the optimum cuts at 0 and costs 1/1. AA can flip at cut 1 for the same cost. CC is fixed, so its alternative is null. An infeasible instance returns a null best plan and an empty alternatives array. CSV then exits with a diagnostic.

- Supply 2–160 complete pairs, 2–8 classes and a minimum of 1–160. IDs are unique and case sensitive. Start with an ASCII letter and use up to 20 ASCII letters, digits, hyphens or underscores in total.
- Use integer literals between −1,000,000 and 1,000,000. Scale both columns equally. JSON files must be UTF-8, up to 64 KiB. The editor takes three unquoted columns with optional header `id,a,b`. CSV output is a report. Save input JSON to reopen a job.
- Only the original ordered Census pairs activate the schematic state grid and decimal labels. Edited or custom pairs use ID tiles and raw units. Compare consistent definitions and geographies. Each observation has equal weight. The method ignores spatial adjacency and sampling uncertainty. Squared error can favour extreme observations.

## Reproduce

```sh
node --test test.mjs
node sweep.mjs
python3 -B reference.py
node benchmark.mjs > ../rerun.json
node benchmark.mjs --case 300 | node cli.mjs -
python3 -B release.py ../bundles
```

[Technical report](REPORT.md) · [Raw evidence](evidence/) · [MIT license](LICENSE)

## 简体中文

密歇根州的人口密度从 2010 年的 174.8 增至 2020 年的 178.0 人／平方英里。默认共用图例把它分到两档。将一条分界从 174.8 移到 170.2，两期便落入同一档，拟合误差只增加约 **0.004124%**。

LegendShift 让制图者逐个检查跨档结论。设定档数和每张图每档的最低地区数，程序先最小化合并后的档内平方误差，再逐行寻找能反转“是否跨档”的最低代价分档。原始观测值不变。不同地区分别求解，不能将各自的方案直接叠加。

在项目目录运行 `node cli.mjs demo --csv` 即可离线复算，无需安装依赖。普查示例输入以十分之一为单位，分界值除以 10、平方误差除以 100 即为图上单位。分界值本身归入较低档。运行 `node cli.mjs tie` 可看到两个同样好的方案给出不同结论。固定行的替代方案为 null，无解时最优方案为 null。

在网页点击“查看替代分档”，再选择 GA，观察佐治亚州的替代方案如何同时反转另外三个州的结论。Tab 定位地图，方向键按输入顺序切换。也可在表格选择。CSV 始终导出最优方案及逐行替代信息，保存输入 JSON 可供再次导入。数据在页面内计算，刷新即重置。

输入 2 至 160 组完整配对，2 至 8 档，每图每档至少 1 至 160 个地区。编号以英文字母开头，限 20 位英文、数字、下划线或短横线，区分大小写且不能重复。两列统一缩放为 ±1,000,000 以内的整数。JSON 限 64 KiB，UTF-8 编码。编辑框可粘贴三列无引号数据，首行可写 id,a,b。仅原顺序的普查配对显示州位置示意和小数单位，自定义数据按输入单位显示。

各观测等权，极端值可能主导结果。请先核对两期统计口径和地域范围。程序不处理空间邻接或抽样误差。复现命令见上方 Reproduce，测试方法和适用范围见[技术报告](REPORT.md)。
