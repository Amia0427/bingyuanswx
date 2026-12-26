/**
 * 病原生物学 · 期末闭卷复习资料体系
 * 全站 18 页导航元数据（零依赖、支持 file:// 离线直开）
 */
(function (global) {
  'use strict';

  var REVIEW_NAV = {
    siteTitle: '病原生物学 · 期末复习手册',
    siteSubtitle: '闭卷合卷：医学寄生虫学 40% + 医学微生物学 60%',
    parts: [
      {
        id: 'home',
        label: '复习总览',
        shortLabel: '总览',
        meta: '全书导航与进度',
        color: '#0F5C70'
      },
      {
        id: 'parasite',
        label: '第一篇 · 医学寄生虫学',
        shortLabel: '寄生虫学',
        meta: '6章 · 12学时 · 占40%',
        color: '#0F766E'
      },
      {
        id: 'bacteria',
        label: '第二篇 · 细菌、四体与真菌',
        shortLabel: '细菌与真菌',
        meta: '7章 · 13学时 · 属60%大块',
        color: '#1D4ED8'
      },
      {
        id: 'virus',
        label: '第三篇 · 医学病毒学',
        shortLabel: '医学病毒学',
        meta: '3章 · 7学时 · 属60%大块',
        color: '#4F46E5'
      },
      {
        id: 'summary',
        label: '第四篇 · 跨章速查总表',
        shortLabel: '速查总表',
        meta: '全书横向对比与易混红黑榜',
        color: '#B45309'
      }
    ],
    pages: [
      {
        id: 'index',
        file: 'index.html',
        title: '期末复习总览中心',
        shortTitle: '期末复习总览中心',
        part: 'home',
        hours: '总览',
        isChapter: false
      },
      /* 第一篇 · 医学寄生虫学（6章，12学时，占期末40%） */
      {
        id: 'p01',
        file: 'p01-zonglun.html',
        title: '第1章 寄生虫学总论',
        shortTitle: '第1章 总论',
        part: 'parasite',
        hours: '2学时',
        isChapter: true
      },
      {
        id: 'p02',
        file: 'p02-yuanchong.html',
        title: '第2章 医学原虫',
        shortTitle: '第2章 医学原虫',
        part: 'parasite',
        hours: '3学时',
        isChapter: true,
        hasSupplement: true
      },
      {
        id: 'p03',
        file: 'p03-xichong.html',
        title: '第3章 医学吸虫',
        shortTitle: '第3章 医学吸虫',
        part: 'parasite',
        hours: '2学时',
        isChapter: true,
        hasSupplement: true
      },
      {
        id: 'p04',
        file: 'p04-taochong.html',
        title: '第4章 医学绦虫',
        shortTitle: '第4章 医学绦虫',
        part: 'parasite',
        hours: '2学时',
        isChapter: true,
        hasSupplement: true
      },
      {
        id: 'p05',
        file: 'p05-xianchong.html',
        title: '第5章 医学线虫',
        shortTitle: '第5章 医学线虫',
        part: 'parasite',
        hours: '2学时',
        isChapter: true,
        hasSupplement: true
      },
      {
        id: 'p06',
        file: 'p06-jiezhi.html',
        title: '第6章 医学节肢动物',
        shortTitle: '第6章 节肢动物',
        part: 'parasite',
        hours: '1学时',
        isChapter: true
      },
      /* 第二篇 · 细菌、四体与真菌（7章，13学时，属微生物60%大块） */
      {
        id: 'm01',
        file: 'm01-xujun-xingtai.html',
        title: '第7章 绪论与细菌形态结构',
        shortTitle: '第7章 细菌形态结构',
        part: 'bacteria',
        hours: '3学时',
        isChapter: true
      },
      {
        id: 'm02',
        file: 'm02-xijun-shengli.html',
        title: '第8章 细菌的生理',
        shortTitle: '第8章 细菌的生理',
        part: 'bacteria',
        hours: '1学时',
        isChapter: true
      },
      {
        id: 'm03',
        file: 'm03-xijun-yichuan.html',
        title: '第9章 细菌的遗传与变异',
        shortTitle: '第9章 细菌遗传变异',
        part: 'bacteria',
        hours: '1.5学时',
        isChapter: true
      },
      {
        id: 'm04',
        file: 'm04-xijun-ganran.html',
        title: '第10章 细菌的感染与致病机制',
        shortTitle: '第10章 细菌感染致病',
        part: 'bacteria',
        hours: '1.5学时',
        isChapter: true
      },
      {
        id: 'm05',
        file: 'm05-changjian-xijun.html',
        title: '第11章 常见病原性细菌',
        shortTitle: '第11章 常见病原菌',
        part: 'bacteria',
        hours: '3学时',
        isChapter: true
      },
      {
        id: 'm06',
        file: 'm06-siti.html',
        title: '第12章 四体（支/螺/立/衣）',
        shortTitle: '第12章 四体',
        part: 'bacteria',
        hours: '2学时',
        isChapter: true
      },
      {
        id: 'm07',
        file: 'm07-zhenjun.html',
        title: '第13章 医学真菌',
        shortTitle: '第13章 医学真菌',
        part: 'bacteria',
        hours: '1学时',
        isChapter: true
      },
      /* 第三篇 · 医学病毒学（3章，7学时，属微生物60%大块） */
      {
        id: 'm08',
        file: 'm08-bingdu-zonglun.html',
        title: '第14章 病毒的基本性状与感染免疫',
        shortTitle: '第14章 病毒总论',
        part: 'virus',
        hours: '3学时',
        isChapter: true
      },
      {
        id: 'm09',
        file: 'm09-liugan-hiv.html',
        title: '第15章 流感病毒与 HIV',
        shortTitle: '第15章 流感与HIV',
        part: 'virus',
        hours: '2学时',
        isChapter: true
      },
      {
        id: 'm10',
        file: 'm10-ganyan.html',
        title: '第16章 肝炎病毒',
        shortTitle: '第16章 肝炎病毒',
        part: 'virus',
        hours: '2学时',
        isChapter: true,
        hasSupplement: true
      },
      /* 第四篇 · 跨章速查总表 */
      {
        id: 'summary',
        file: 'summary-master.html',
        title: '全书跨章横向速查总表与易混红黑榜',
        shortTitle: '跨章速查总表',
        part: 'summary',
        hours: '综合',
        isChapter: false
      }
    ]
  };

  global.REVIEW_NAV = REVIEW_NAV;
})(window);
