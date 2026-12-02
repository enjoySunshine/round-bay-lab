#!/usr/bin/env node
/*
 * scripts/verify-round-bay.cjs
 * “圆灯翼地 + 三角箱圆标”页面的同源验收脚本：
 *   1) round-bay/geometry.js 的全部几何/点位/贴点断言（页面使用同一份数据）
 *   2) index.html 的静态页面结构与必须出现的坐标、距离、图元
 *   3) 仓库自带 dist/main.cjs（flatten-js）独立复核面积、走向、包含、距离
 *   4) 并 / 交 / 差后，旧直边多边形与带圆弧旧面的圆心、半径、面积保持原样
 *
 * 运行：node scripts/verify-round-bay.cjs
 * 退出码 0 表示全部通过。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const Lab = require(path.join(__dirname, '..', 'round-bay', 'geometry.js'));

let passes = 0;
let failures = 0;

function check(name, condition, detail) {
  if (condition) {
    passes += 1;
    console.log('  PASS  ' + name);
  } else {
    failures += 1;
    console.log('  FAIL  ' + name + (detail ? '  -> ' + detail : ''));
  }
}

function approx(a, b, tol) {
  return Math.abs(a - b) <= tol;
}

console.log('\n== 1. 页面同源几何核对（round-bay/geometry.js）==');
const report = Lab.evaluateAll();
for (const item of report.checks) {
  check('[' + item.group + '] ' + item.label, item.pass,
    'expected=' + item.expected + '; actual=' + item.actual + (item.detail ? '; ' + item.detail : ''));
}
check('几何核对总数为 31 项且全部通过', report.checks.length === 31 && report.allPass,
  'count=' + report.checks.length + ', failed=' + report.failed);

console.log('\n== 2. index.html 页面结构与题述口径 ==');
const htmlPath = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const requiredTokens = [
  ['页面标题', '<title>圆灯翼地与三角圆标验收图</title>'],
  ['场地闭合 SVG', 'id="site-svg"'],
  ['三角箱 SVG', 'id="box-svg"'],
  ['场地闭合多边形', 'id="site-outline"'],
  ['圆灯整圆', 'id="lamp-circle"'],
  ['圆标整圆', 'id="label-circle"'],
  ['圆灯圆心数据', 'data-center="4,4"'],
  ['圆灯半径数据', 'data-radius="4"'],
  ['圆标圆心数据', 'data-center="2,2"'],
  ['圆标半径数据', 'data-radius="2"'],
  ['右翼点坐标', '(12,2)'],
  ['右翼距离', '8.2462'],
  ['内墙中点坐标', '(8,6)'],
  ['内墙距离', '4.4721'],
  ['地界外点坐标', '(9,6)'],
  ['内角贴点坐标', '(8,4)'],
  ['三角顶点 (6,0)', '(6,0)'],
  ['三角顶点 (0,8)', '(0,8)'],
  ['箱外点 (5,5)', '(5,5)'],
  ['圆标斜边切点', '(3.6,3.2)'],
  ['场地面积 88', '88'],
  ['箱面面积 24', '24'],
  ['独立工单提示', '不跟圆灯混成同一张圆'],
  ['同源几何模块', 'round-bay/geometry.js'],
  ['仓库 UMD 独立复核', 'dist/main.umd.js']
];
for (const [name, token] of requiredTokens) {
  check('HTML 含 ' + name, html.indexOf(token) >= 0, 'missing: ' + token);
}
check('页面不依赖外部 CDN/http 资源', !/https?:\/\/(?!www\.w3\.org\/2000\/svg)[^\s"']+/.test(html.replace(/https?:\/\/www\.w3\.org\/2000\/svg/g, '')),
  'found remote URL');
check('两个 SVG 均声明 xmlns', (html.match(/<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g) || []).length >= 2);

// 写出纯 SVG 快照，便于在无浏览器环境中做结构检查或人工查看。
const snapDir = '/tmp/round-bay-check';
fs.mkdirSync(snapDir, { recursive: true });
const siteSvgMatch = html.match(/<svg[^>]*id="site-svg"[\s\S]*?<\/svg>/);
const boxSvgMatch = html.match(/<svg[^>]*id="box-svg"[\s\S]*?<\/svg>/);
if (siteSvgMatch) fs.writeFileSync(path.join(snapDir, 'site.svg'), siteSvgMatch[0]);
if (boxSvgMatch) fs.writeFileSync(path.join(snapDir, 'box.svg'), boxSvgMatch[0]);
check('已导出 SVG 快照到 ' + snapDir, !!siteSvgMatch && !!boxSvgMatch);

console.log('\n== 3. 仓库 flatten-js dist/main.cjs 独立复核 ==');
let FL;
try {
  FL = require(path.join(__dirname, '..', 'dist', 'main.cjs'));
  check('dist/main.cjs 可加载并导出 Polygon/Point/BooleanOperations',
    !!FL.Polygon && !!FL.Point && !!FL.BooleanOperations.unify);
} catch (error) {
  check('dist/main.cjs 可加载', false, error.message);
  finish();
}

const siteVerts = Lab.SITE.vertices.map(([x, y]) => new FL.Point(x, y));
const boxVerts = Lab.BOX.vertices.map(([x, y]) => new FL.Point(x, y));
const site = new FL.Polygon(siteVerts);
const box = new FL.Polygon(boxVerts);

check('库计算场地面积 = 88', approx(site.area(), 88, 1e-9), 'area=' + site.area());
check('库计算三角箱面积 = 24', approx(box.area(), 24, 1e-9), 'area=' + box.area());
check('场地序列在库中为 CCW（ORIENTATION.CCW=-1）',
  [...site.faces][0].orientation() === FL.ORIENTATION.CCW, 'orientation=' + [...site.faces][0].orientation());
check('三角序列在库中为 CCW', [...box.faces][0].orientation() === FL.ORIENTATION.CCW);

const libraryPointChecks = [
  [site, [12, 2], true, '右翼 (12,2) 在场地内'],
  [site, [8, 6], true, '内墙 (8,6) 在场地边界上（contains 含边界）'],
  [site, [9, 6], false, '地界外 (9,6) 不在场地内'],
  [box, [5, 5], false, '(5,5) 不在三角箱内']
];
for (const [polygon, xy, expected, label] of libraryPointChecks) {
  check(label, polygon.contains(new FL.Point(xy[0], xy[1])) === expected);
}
check('ray_shoot 将 (8,6) 判为 BOUNDARY',
  FL.ray_shoot(site, new FL.Point(8, 6)) === FL.BOUNDARY);
check('ray_shoot 将 (9,6) 判为 OUTSIDE',
  FL.ray_shoot(site, new FL.Point(9, 6)) === FL.OUTSIDE);

const d12 = new FL.Point(12, 2).distanceTo(new FL.Point(4, 4))[0];
const d86 = new FL.Point(8, 6).distanceTo(new FL.Point(4, 4))[0];
check('库距离 (12,2)->(4,4) = 8.246211...', approx(d12, Math.sqrt(68), 1e-12) && d12.toFixed(4) === '8.2462', 'd=' + d12);
check('库距离 (8,6)->(4,4) = 4.472136...', approx(d86, Math.sqrt(20), 1e-12) && d86.toFixed(4) === '4.4721', 'd=' + d86);
const d55 = new FL.Point(5, 5).distanceTo(new FL.Point(2, 2))[0];
check('库距离 (5,5)->(2,2) = 4.242641...', d55.toFixed(4) === '4.2426', 'd=' + d55);

console.log('\n== 4. 并 / 交 / 差与旧面不变量 ==');
// 题述坐标中三角箱完全位于左侧 8×8 方地内；这里仅用库做布尔回归，
// 页面仍把三角箱作为一旁的独立工单绘制，不与场地圆灯合并。
const unionSiteBox = FL.BooleanOperations.unify(site, box);
const intersectSiteBox = FL.BooleanOperations.intersect(site, box);
const subtractSiteBox = FL.BooleanOperations.subtract(site, box);
check('场地 ∪ 三角箱面积 = 88（三角在方地内）', approx(unionSiteBox.area(), 88, 1e-8), 'area=' + unionSiteBox.area());
check('场地 ∩ 三角箱面积 = 24', approx(intersectSiteBox.area(), 24, 1e-8), 'area=' + intersectSiteBox.area());
check('场地 − 三角箱面积 = 64', approx(subtractSiteBox.area(), 64, 1e-8), 'area=' + subtractSiteBox.area());
check('布尔后原场地面面积仍为 88', approx(site.area(), 88, 1e-10), 'after=' + site.area());
check('布尔后原三角箱面面积仍为 24', approx(box.area(), 24, 1e-10), 'after=' + box.area());

// 带圆弧的旧面：圆心 (-3,-3)、半径 1.5、面积 2.25π；
// 它完整位于旧直边矩形 [-5,-1]×[-5,-1] 内。
const oldArc = new FL.Polygon();
oldArc.addFace([FL.circle(new FL.Point(-3, -3), 1.5).toArc(FL.CW)]);
const oldRect = new FL.Polygon([
  new FL.Point(-5, -5), new FL.Point(-1, -5),
  new FL.Point(-1, -1), new FL.Point(-5, -1)
]);
const oldArcAreaBefore = oldArc.area();
const oldRectAreaBefore = oldRect.area();
const oldArcEdge = [...oldArc.faces][0].first.shape;
const oldCenterBefore = { x: oldArcEdge.center.x, y: oldArcEdge.center.y };
const oldRadiusBefore = oldArcEdge.r;

const oldUnion = FL.BooleanOperations.unify(oldArc, oldRect);
const oldIntersection = FL.BooleanOperations.intersect(oldArc, oldRect);
const oldDifference = FL.BooleanOperations.subtract(oldArc, oldRect);
check('旧圆弧面 ∪ 矩形面积 = 16', approx(oldUnion.area(), 16, 1e-8), 'area=' + oldUnion.area());
check('旧圆弧面 ∩ 矩形面积 = 2.25π', approx(oldIntersection.area(), 2.25 * Math.PI, 1e-8), 'area=' + oldIntersection.area());
check('旧圆弧面 − 矩形面积 = 0（圆在矩形内）', approx(oldDifference.area(), 0, 1e-8), 'area=' + oldDifference.area());

const oldArcEdgeAfter = [...oldArc.faces][0].first.shape;
check('并/交/差后旧圆弧面面积保持 2.25π', approx(oldArc.area(), oldArcAreaBefore, 1e-12) &&
  approx(oldArc.area(), 2.25 * Math.PI, 1e-10), 'area=' + oldArc.area());
check('并/交/差后旧圆弧圆心保持 (-3,-3)',
  oldArcEdgeAfter.center.x === oldCenterBefore.x && oldArcEdgeAfter.center.y === oldCenterBefore.y &&
  oldArcEdgeAfter.center.x === -3 && oldArcEdgeAfter.center.y === -3,
  'center=(' + oldArcEdgeAfter.center.x + ',' + oldArcEdgeAfter.center.y + ')');
check('并/交/差后旧圆弧半径保持 1.5', approx(oldArcEdgeAfter.r, oldRadiusBefore, 1e-12) &&
  approx(oldArcEdgeAfter.r, 1.5, 1e-12), 'r=' + oldArcEdgeAfter.r);
check('并/交/差后旧直边多边形面积保持 16', approx(oldRect.area(), oldRectAreaBefore, 1e-12) &&
  approx(oldRect.area(), 16, 1e-10), 'area=' + oldRect.area());

let umd;
try {
  umd = require(path.join(__dirname, '..', 'dist', 'main.umd.js'));
  check('浏览器 UMD 构建可加载并导出 Polygon', !!umd.Polygon && !!umd.BooleanOperations);
} catch (error) {
  check('浏览器 UMD 构建可加载', false, error.message);
}

function finish() {
  console.log('\n========================================');
  console.log('通过 ' + passes + ' 项，失败 ' + failures + ' 项。');
  if (failures > 0) {
    console.log('结果：FAIL');
    process.exitCode = 1;
  } else {
    console.log('结果：ALL ROUND-BAY CHECKS PASSED');
  }
}
finish();
