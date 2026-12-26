/**
 * 病原生物学 · 期末闭卷复习交互引擎
 * 零外部依赖、零 fetch、零 ES Module，兼容 file:// 本地双击直开
 */
(function (global, doc) {
  'use strict';

  var STORAGE_KEYS = {
    theme: 'by_review_theme_v1',
    progress: 'by_review_progress_v1',
    totals: 'by_review_totals_v1',
    quiz: 'by_review_quiz_v1',
    hideSources: 'by_review_hide_sources_v1'
  };

  /* -------------------- 安全 localStorage 封装 -------------------- */
  var store = {
    get: function (key, fallback) {
      try {
        var raw = global.localStorage.getItem(key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, val) {
      try {
        global.localStorage.setItem(key, JSON.stringify(val));
      } catch (e) {
        /* 隐私模式或存储受限时静默降级 */
      }
    },
    remove: function (key) {
      try {
        global.localStorage.removeItem(key);
      } catch (e) {
        /* noop */
      }
    }
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function getProgressMap() {
    var m = store.get(STORAGE_KEYS.progress, {});
    return m && typeof m === 'object' ? m : {};
  }

  function getTotalsMap() {
    var m = store.get(STORAGE_KEYS.totals, {});
    return m && typeof m === 'object' ? m : {};
  }

  function getQuizMap() {
    var m = store.get(STORAGE_KEYS.quiz, {});
    return m && typeof m === 'object' ? m : {};
  }

  function getPageTotalInfo(pageId) {
    var totals = getTotalsMap();
    var entry = totals[pageId];
    if (entry && typeof entry === 'object' && Array.isArray(entry.ids)) {
      return { total: entry.ids.length, ids: entry.ids };
    }
    if (typeof entry === 'number') {
      return { total: entry, ids: null };
    }
    /* 回退到离线搜索索引中的章节知识点列表（首次打开首页即可看到全书总点数） */
    var idx = global.REVIEW_SEARCH_INDEX;
    if (idx && idx.chapters && idx.chapters[pageId]) {
      var c = idx.chapters[pageId];
      if (Array.isArray(c.kpIds)) {
        return { total: c.kpIds.length, ids: c.kpIds };
      }
    }
    return { total: 0, ids: null };
  }

  function countMasteredForPage(pageId, progressMap) {
    var info = getPageTotalInfo(pageId);
    if (!info.total) return { done: 0, total: 0 };
    var done = 0;
    if (info.ids) {
      for (var i = 0; i < info.ids.length; i++) {
        if (progressMap[info.ids[i]]) done++;
      }
    } else {
      var prefix = pageId + '-';
      for (var k in progressMap) {
        if (Object.prototype.hasOwnProperty.call(progressMap, k) && progressMap[k] && k.indexOf(prefix) === 0) {
          done++;
        }
      }
    }
    return { done: done, total: info.total };
  }

  /* -------------------- 主题初始化（尽早执行避免闪白） -------------------- */
  function applyTheme(theme) {
    var t = theme === 'dark' ? 'dark' : 'light';
    doc.documentElement.setAttribute('data-theme', t);
    store.set(STORAGE_KEYS.theme, t);
    var btn = doc.getElementById('btn-theme-toggle');
    if (btn) {
      btn.textContent = t === 'dark' ? '☀️ 浅色' : '🌙 暗色';
      btn.setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
    }
  }

  applyTheme(store.get(STORAGE_KEYS.theme, 'light'));

  /* -------------------- 主入口 -------------------- */
  doc.addEventListener('DOMContentLoaded', function () {
    var body = doc.body;
    var pageId = body.getAttribute('data-page-id') || '';
    var nav = global.REVIEW_NAV || { parts: [], pages: [] };
    var kpCards = Array.prototype.slice.call(doc.querySelectorAll('.kp-card'));

    /* 恢复溯源隐藏状态 */
    if (store.get(STORAGE_KEYS.hideSources, false)) {
      body.classList.add('hide-sources');
    }

    /* 记录当前页知识点列表到 localStorage，供首页汇总 */
    var currentKpIds = [];
    kpCards.forEach(function (card, idx) {
      var kpId = card.getAttribute('data-kp-id') || card.id || (pageId + '-kp' + (idx + 1));
      if (!card.getAttribute('data-kp-id')) card.setAttribute('data-kp-id', kpId);
      if (!card.id) card.id = kpId;
      currentKpIds.push(kpId);
    });

    if (pageId && currentKpIds.length > 0) {
      var totals = getTotalsMap();
      totals[pageId] = { total: currentKpIds.length, ids: currentKpIds };
      store.set(STORAGE_KEYS.totals, totals);
    }

    /* 渲染各个模块 */
    renderSidebar(nav, pageId, kpCards);
    renderTopbar(pageId, kpCards);
    setupMasteryButtons(pageId, kpCards);
    setupCloze();
    setupLightbox();
    setupQuiz(pageId);
    renderChapterPager(nav, pageId);
    setupPrintDetailsExpand();
    setupKeyboardShortcuts();

    if (pageId === 'index') {
      initHomePage(nav);
    }

    updateAllProgressUI(pageId, kpCards);
  });

  /* ==========================================================================
     1. 侧边栏渲染（跨章目录 + 当前页 TOC + 打卡进度）
     ========================================================================== */
  function renderSidebar(nav, pageId, kpCards) {
    var sidebar = doc.getElementById('sidebar');
    if (!sidebar) return;

    var progressMap = getProgressMap();
    var currentPageObj = null;
    for (var i = 0; i < nav.pages.length; i++) {
      if (nav.pages[i].id === pageId) {
        currentPageObj = nav.pages[i];
        break;
      }
    }
    var currentPart = currentPageObj ? currentPageObj.part : (doc.body.getAttribute('data-part') || 'home');

    /* 构造当前页 TOC */
    var tocItems = [];
    kpCards.forEach(function (card) {
      var heading = card.querySelector('.kp-header h2, .kp-header h3, h2, h3');
      var text = heading ? heading.textContent.trim() : card.id;
      tocItems.push({
        id: card.id,
        kpId: card.getAttribute('data-kp-id'),
        label: text,
        isKp: true
      });
    });

    var specialSections = [
      { id: 'pitfalls', label: '⚠ 本章高频易错点' },
      { id: 'quiz', label: '📝 本章交互自测' },
      { id: 'cram', label: '⚡ 考前3分钟速记' }
    ];
    specialSections.forEach(function (sec) {
      if (doc.getElementById(sec.id)) {
        tocItems.push({ id: sec.id, kpId: null, label: sec.label, isKp: false });
      }
    });

    var tocHtml = '';
    if (tocItems.length > 0) {
      tocHtml += '<div class="toc-box" id="page-toc">';
      tocHtml += '<div class="toc-box-title"><span>本页知识点目录</span><span>' + kpCards.length + ' 项</span></div>';
      tocHtml += '<ul class="toc-list">';
      tocItems.forEach(function (item) {
        var dotCls = item.isKp
          ? ('toc-dot' + (progressMap[item.kpId] ? ' is-done' : ''))
          : 'toc-dot is-special';
        tocHtml += '<li><a class="toc-link" href="#' + escapeHtml(item.id) + '" data-toc-target="' + escapeHtml(item.id) + '"' +
          (item.kpId ? ' data-toc-kp="' + escapeHtml(item.kpId) + '"' : '') + '>' +
          '<span class="' + dotCls + '"></span>' +
          '<span class="toc-text">' + escapeHtml(item.label) + '</span></a></li>';
      });
      tocHtml += '</ul></div>';
    }

    /* 构造跨章导航 */
    var navHtml = '<div class="sidebar-section-label">全书 18 页目录</div>';
    nav.parts.forEach(function (part) {
      var pagesInPart = nav.pages.filter(function (p) { return p.part === part.id; });
      if (pagesInPart.length === 0) return;

      if (part.id === 'home' || part.id === 'summary') {
        pagesInPart.forEach(function (p) {
          var isCur = p.id === pageId;
          navHtml += '<ul class="nav-links" style="padding-left:0;margin:0.2rem 0;"><li>' +
            '<a class="nav-item-link' + (isCur ? ' is-current' : '') + '" href="' + escapeHtml(p.file) + '" data-nav-id="' + escapeHtml(p.id) + '">' +
            '<span class="nav-item-title"><span class="nav-group-stripe" style="background:' + escapeHtml(part.color) + '"></span>' + escapeHtml(p.shortTitle || p.title) + '</span>' +
            '<span class="nav-item-badge">' + escapeHtml(p.hours || '') + '</span>' +
            '</a></li></ul>';
        });
        return;
      }

      var openAttr = (part.id === currentPart || pageId === 'index') ? ' open' : '';
      navHtml += '<details class="nav-group"' + openAttr + '>';
      navHtml += '<summary><span><span class="nav-group-stripe" style="background:' + escapeHtml(part.color) + '"></span>' +
        escapeHtml(part.label) + '</span></summary>';
      navHtml += '<ul class="nav-links">';
      pagesInPart.forEach(function (p) {
        var isCur = p.id === pageId;
        var st = countMasteredForPage(p.id, progressMap);
        var badgeText = st.total > 0 ? (st.done === st.total ? '✓ ' + st.done + '/' + st.total : st.done + '/' + st.total) : (p.hours || '');
        var badgeCls = 'nav-item-badge' + (st.total > 0 && st.done === st.total ? ' is-complete' : '');
        navHtml += '<li><a class="nav-item-link' + (isCur ? ' is-current' : '') + '" href="' + escapeHtml(p.file) + '" data-nav-id="' + escapeHtml(p.id) + '">' +
          '<span class="nav-item-title">' + escapeHtml(p.shortTitle || p.title) + '</span>' +
          '<span class="' + badgeCls + '" data-nav-badge="' + escapeHtml(p.id) + '">' + escapeHtml(badgeText) + '</span>' +
          '</a></li>';
      });
      navHtml += '</ul></details>';
    });

    sidebar.innerHTML =
      '<div class="sidebar-head">' +
        '<a class="sidebar-brand" href="index.html">' +
          '<span class="sidebar-brand-title">' + escapeHtml(nav.siteTitle || '病原生物学复习') + '</span>' +
          '<span class="sidebar-brand-sub">' + escapeHtml(nav.siteSubtitle || '寄生虫 40% + 微生物 60%') + '</span>' +
        '</a>' +
        '<button type="button" class="sidebar-close-btn" id="btn-sidebar-close" aria-label="关闭目录">×</button>' +
      '</div>' +
      '<div class="sidebar-scroll">' + tocHtml + navHtml + '</div>';

    /* 移动端遮罩层 */
    var backdrop = doc.getElementById('sidebar-backdrop');
    if (!backdrop) {
      backdrop = doc.createElement('div');
      backdrop.id = 'sidebar-backdrop';
      backdrop.className = 'sidebar-backdrop';
      doc.body.appendChild(backdrop);
    }

    function closeDrawer() {
      sidebar.classList.remove('is-open');
      backdrop.classList.remove('is-open');
    }

    var closeBtn = doc.getElementById('btn-sidebar-close');
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    backdrop.addEventListener('click', closeDrawer);
    sidebar.addEventListener('click', function (e) {
      if (e.target.closest('a.toc-link')) {
        closeDrawer();
      }
    });

    /* TOC 当前阅读位置高亮 */
    if (tocItems.length > 0 && 'IntersectionObserver' in global) {
      var tocLinks = Array.prototype.slice.call(sidebar.querySelectorAll('.toc-link'));
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            var id = entry.target.id;
            tocLinks.forEach(function (lnk) {
              lnk.classList.toggle('is-active', lnk.getAttribute('data-toc-target') === id);
            });
          }
        });
      }, { rootMargin: '-18% 0px -70% 0px', threshold: 0 });

      tocItems.forEach(function (item) {
        var el = doc.getElementById(item.id);
        if (el) observer.observe(el);
      });
    }
  }

  /* ==========================================================================
     2. 顶部吸顶工具栏（进度条、背诵遮罩、溯源开关、分级筛选、页内搜索、暗色、打印）
     ========================================================================== */
  function renderTopbar(pageId, kpCards) {
    var topbar = doc.getElementById('topbar');
    if (!topbar) return;

    var hasKps = kpCards.length > 0;
    var hasCloze = doc.querySelectorAll('.cloze').length > 0;
    var hideSources = doc.body.classList.contains('hide-sources');
    var currentTheme = doc.documentElement.getAttribute('data-theme') || 'light';

    var progressHtml = hasKps
      ? '<div class="progress-pill" title="本章知识点掌握进度">' +
          '<span id="topbar-progress-text">已掌握 0 / ' + kpCards.length + '</span>' +
          '<span class="progress-track"><span class="progress-fill" id="topbar-progress-fill"></span></span>' +
        '</div>'
      : '';

    var reciteHtml = hasCloze
      ? '<button type="button" class="tb-btn" id="btn-recite-toggle" title="快捷键 R：隐藏关键术语进行背诵自测">🧠 背诵遮罩 <span class="tb-kbd">R</span></button>' +
        '<button type="button" class="tb-btn" id="btn-recite-reveal-all" style="display:none;">全部显露</button>' +
        '<button type="button" class="tb-btn" id="btn-recite-hide-all" style="display:none;">全部隐藏</button>'
      : '';

    var sourceHtml = doc.querySelector('.source-tag')
      ? '<button type="button" class="tb-btn' + (hideSources ? ' is-active' : '') + '" id="btn-source-toggle" title="快捷键 S：切换课件页码溯源显示">' +
          (hideSources ? '👁 显示溯源' : '🏷 隐藏溯源') + ' <span class="tb-kbd">S</span></button>'
      : '';

    var filterRowHtml = '';
    if (hasKps) {
      filterRowHtml =
        '<div class="topbar-row-filters">' +
          '<div class="filter-chips" id="kp-filter-bar">' +
            '<button type="button" class="filter-chip is-active" data-filter="all">全部</button>' +
            '<button type="button" class="filter-chip" data-filter="master">仅掌握</button>' +
            '<button type="button" class="filter-chip" data-filter="keyhard">重难点</button>' +
            '<button type="button" class="filter-chip" data-filter="pitfalls">易错点</button>' +
            '<button type="button" class="filter-chip" id="btn-hide-supp" data-toggle-supp="1">隐藏课纲补充</button>' +
            '<span class="filter-status" id="filter-status-text"></span>' +
          '</div>' +
          '<div class="page-search-box">' +
            '<input type="search" id="page-search-input" class="page-search-input" placeholder="页内搜索..." aria-label="页内搜索">' +
            '<span class="page-search-count" id="page-search-count"></span>' +
            '<button type="button" class="page-search-nav" id="btn-search-prev" title="上一处">↑</button>' +
            '<button type="button" class="page-search-nav" id="btn-search-next" title="下一处">↓</button>' +
            '<button type="button" class="page-search-nav" id="btn-search-clear" title="清空">×</button>' +
          '</div>' +
        '</div>';
    } else {
      filterRowHtml =
        '<div class="topbar-row-filters">' +
          '<div class="filter-status">快速工具：支持页内关键词检索、暗色护眼与 A4 打印</div>' +
          '<div class="page-search-box">' +
            '<input type="search" id="page-search-input" class="page-search-input" placeholder="页内搜索..." aria-label="页内搜索">' +
            '<span class="page-search-count" id="page-search-count"></span>' +
            '<button type="button" class="page-search-nav" id="btn-search-prev" title="上一处">↑</button>' +
            '<button type="button" class="page-search-nav" id="btn-search-next" title="下一处">↓</button>' +
            '<button type="button" class="page-search-nav" id="btn-search-clear" title="清空">×</button>' +
          '</div>' +
        '</div>';
    }

    topbar.innerHTML =
      '<div class="topbar-row">' +
        '<div class="topbar-group">' +
          '<button type="button" class="tb-btn tb-btn-menu" id="btn-sidebar-open">☰ 目录</button>' +
          progressHtml +
        '</div>' +
        '<div class="topbar-group">' +
          reciteHtml +
          sourceHtml +
          '<button type="button" class="tb-btn" id="btn-theme-toggle">' + (currentTheme === 'dark' ? '☀️ 浅色' : '🌙 暗色') + '</button>' +
          '<button type="button" class="tb-btn" id="btn-print-page" title="A4 打印或导出 PDF">🖨 打印</button>' +
        '</div>' +
      '</div>' +
      filterRowHtml;

    /* 绑定事件 */
    var openBtn = doc.getElementById('btn-sidebar-open');
    if (openBtn) {
      openBtn.addEventListener('click', function () {
        var sb = doc.getElementById('sidebar');
        var bd = doc.getElementById('sidebar-backdrop');
        if (sb) sb.classList.add('is-open');
        if (bd) bd.classList.add('is-open');
      });
    }

    var themeBtn = doc.getElementById('btn-theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var cur = doc.documentElement.getAttribute('data-theme') || 'light';
        applyTheme(cur === 'dark' ? 'light' : 'dark');
      });
    }

    var printBtn = doc.getElementById('btn-print-page');
    if (printBtn) {
      printBtn.addEventListener('click', function () {
        global.print();
      });
    }

    var sourceBtn = doc.getElementById('btn-source-toggle');
    if (sourceBtn) {
      sourceBtn.addEventListener('click', toggleSources);
    }

    var reciteBtn = doc.getElementById('btn-recite-toggle');
    if (reciteBtn) {
      reciteBtn.addEventListener('click', toggleReciteMode);
    }
    var revealAllBtn = doc.getElementById('btn-recite-reveal-all');
    if (revealAllBtn) {
      revealAllBtn.addEventListener('click', function () {
        doc.querySelectorAll('.cloze').forEach(function (el) { el.classList.add('revealed'); });
      });
    }
    var hideAllBtn = doc.getElementById('btn-recite-hide-all');
    if (hideAllBtn) {
      hideAllBtn.addEventListener('click', function () {
        doc.querySelectorAll('.cloze').forEach(function (el) { el.classList.remove('revealed'); });
      });
    }

    setupFilters(kpCards);
    setupInPageSearch();
  }

  function toggleReciteMode() {
    var active = doc.body.classList.toggle('recite-mode');
    var btn = doc.getElementById('btn-recite-toggle');
    var revealBtn = doc.getElementById('btn-recite-reveal-all');
    var hideBtn = doc.getElementById('btn-recite-hide-all');
    if (btn) btn.classList.toggle('is-active', active);
    if (revealBtn) revealBtn.style.display = active ? 'inline-flex' : 'none';
    if (hideBtn) hideBtn.style.display = active ? 'inline-flex' : 'none';
    if (active) {
      doc.querySelectorAll('.cloze.revealed').forEach(function (el) { el.classList.remove('revealed'); });
    }
  }

  function toggleSources() {
    var hidden = doc.body.classList.toggle('hide-sources');
    store.set(STORAGE_KEYS.hideSources, hidden);
    var btn = doc.getElementById('btn-source-toggle');
    if (btn) {
      btn.classList.toggle('is-active', hidden);
      btn.innerHTML = (hidden ? '👁 显示溯源' : '🏷 隐藏溯源') + ' <span class="tb-kbd">S</span>';
    }
  }

  /* ==========================================================================
     3. 分级筛选（全部 / 仅掌握 / 重难点 / 易错点 / 隐藏课纲补充）
     ========================================================================== */
  function setupFilters(kpCards) {
    var filterBar = doc.getElementById('kp-filter-bar');
    if (!filterBar || kpCards.length === 0) return;

    var state = { mode: 'all', hideSupp: false };
    var statusEl = doc.getElementById('filter-status-text');
    var mainEl = doc.querySelector('.main-content');

    /* 插入筛选提示条 */
    var banner = doc.createElement('div');
    banner.className = 'filter-banner';
    banner.id = 'kp-filter-banner';
    banner.innerHTML = '<span id="kp-filter-banner-text"></span><button type="button" class="tb-btn" id="btn-reset-filter">恢复全部显示</button>';
    var firstKp = kpCards[0];
    if (firstKp && firstKp.parentNode) {
      firstKp.parentNode.insertBefore(banner, firstKp);
    } else if (mainEl) {
      mainEl.insertBefore(banner, mainEl.firstChild);
    }

    function applyFilters() {
      var shownCount = 0;
      var suppBlocks = doc.querySelectorAll('.supplement-block');

      kpCards.forEach(function (card) {
        var lvl = (card.getAttribute('data-level') || '').toLowerCase();
        var prio = (card.getAttribute('data-priority') || '').toLowerCase();
        var srcType = (card.getAttribute('data-source-type') || 'slide').toLowerCase();

        var matchMode = true;
        if (state.mode === 'master') {
          matchMode = (lvl === 'master');
        } else if (state.mode === 'keyhard') {
          matchMode = (prio === 'key' || prio === 'hard' || prio === 'both');
        } else if (state.mode === 'pitfalls') {
          matchMode = false;
        }

        var matchSupp = !(state.hideSupp && srcType === 'supplement');
        var visible = matchMode && matchSupp;
        card.classList.toggle('is-filtered-out', !visible);
        if (visible) shownCount++;
      });

      suppBlocks.forEach(function (blk) {
        blk.classList.toggle('is-filtered-out', state.hideSupp);
      });

      var isFiltered = state.mode !== 'all' || state.hideSupp;
      if (statusEl) {
        if (state.mode === 'pitfalls') {
          statusEl.textContent = '聚焦易错点';
        } else if (isFiltered) {
          statusEl.textContent = '显示 ' + shownCount + '/' + kpCards.length + ' 项';
        } else {
          statusEl.textContent = '';
        }
      }

      var bannerText = doc.getElementById('kp-filter-banner-text');
      if (banner && bannerText) {
        if (state.mode === 'pitfalls') {
          bannerText.textContent = '当前处于「易错点」聚焦视图，知识点卡片已折叠隐藏。';
          banner.classList.add('is-visible');
          var pf = doc.getElementById('pitfalls');
          if (pf) pf.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (isFiltered) {
          bannerText.textContent = '当前筛选条件显示 ' + shownCount + ' / ' + kpCards.length + ' 个知识点' + (state.hideSupp ? '（已隐藏课纲补充）' : '') + '。';
          banner.classList.add('is-visible');
        } else {
          banner.classList.remove('is-visible');
        }
      }
    }

    filterBar.addEventListener('click', function (e) {
      var btn = e.target.closest('button.filter-chip');
      if (!btn) return;

      if (btn.getAttribute('data-toggle-supp')) {
        state.hideSupp = !state.hideSupp;
        btn.classList.toggle('is-toggle-on', state.hideSupp);
        applyFilters();
        return;
      }

      var mode = btn.getAttribute('data-filter');
      if (!mode) return;
      state.mode = mode;
      filterBar.querySelectorAll('[data-filter]').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
      });
      applyFilters();
    });

    var resetBtn = doc.getElementById('btn-reset-filter');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state.mode = 'all';
        state.hideSupp = false;
        filterBar.querySelectorAll('[data-filter]').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-filter') === 'all');
        });
        var suppBtn = doc.getElementById('btn-hide-supp');
        if (suppBtn) suppBtn.classList.remove('is-toggle-on');
        applyFilters();
      });
    }
  }

  /* ==========================================================================
     4. 页内搜索（高亮 + 上下跳转）
     ========================================================================== */
  function setupInPageSearch() {
    var input = doc.getElementById('page-search-input');
    var countEl = doc.getElementById('page-search-count');
    var prevBtn = doc.getElementById('btn-search-prev');
    var nextBtn = doc.getElementById('btn-search-next');
    var clearBtn = doc.getElementById('btn-search-clear');
    var root = doc.querySelector('.main-content');
    if (!input || !root) return;

    var marks = [];
    var activeIdx = -1;
    var timer = null;

    function clearHighlights() {
      var existing = root.querySelectorAll('mark.search-hl');
      for (var i = 0; i < existing.length; i++) {
        var m = existing[i];
        var parent = m.parentNode;
        if (parent) {
          parent.replaceChild(doc.createTextNode(m.textContent), m);
          parent.normalize();
        }
      }
      marks = [];
      activeIdx = -1;
      if (countEl) countEl.textContent = '';
    }

    function jumpTo(index) {
      if (marks.length === 0) return;
      if (activeIdx >= 0 && marks[activeIdx]) {
        marks[activeIdx].classList.remove('is-active');
      }
      activeIdx = (index + marks.length) % marks.length;
      var target = marks[activeIdx];
      /* 若命中项位于折叠 details 内，自动展开 */
      var p = target.parentElement;
      while (p) {
        if (p.tagName === 'DETAILS' && !p.open) p.open = true;
        p = p.parentElement;
      }
      target.classList.add('is-active');
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (countEl) countEl.textContent = (activeIdx + 1) + '/' + marks.length;
    }

    function runSearch() {
      clearHighlights();
      var q = input.value.trim();
      if (q.length < 1) return;

      var re = new RegExp(escapeRegExp(q), 'gi');
      var walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: function (node) {
          if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          var p = node.parentElement;
          if (!p) return NodeFilter.FILTER_REJECT;
          var tag = p.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'MARK' || tag === 'INPUT' || tag === 'TEXTAREA') {
            return NodeFilter.FILTER_REJECT;
          }
          if (p.closest('.is-filtered-out')) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      });

      var textNodes = [];
      var cur;
      while ((cur = walker.nextNode())) {
        if (re.test(cur.nodeValue)) {
          textNodes.push(cur);
        }
        re.lastIndex = 0;
      }

      textNodes.forEach(function (node) {
        var text = node.nodeValue;
        var frag = doc.createDocumentFragment();
        var lastIdx = 0;
        re.lastIndex = 0;
        var match;
        while ((match = re.exec(text)) !== null) {
          if (match.index > lastIdx) {
            frag.appendChild(doc.createTextNode(text.slice(lastIdx, match.index)));
          }
          var mark = doc.createElement('mark');
          mark.className = 'search-hl';
          mark.textContent = match[0];
          frag.appendChild(mark);
          marks.push(mark);
          lastIdx = re.lastIndex;
          if (match[0].length === 0) re.lastIndex++;
        }
        if (lastIdx < text.length) {
          frag.appendChild(doc.createTextNode(text.slice(lastIdx)));
        }
        if (node.parentNode) {
          node.parentNode.replaceChild(frag, node);
        }
      });

      if (marks.length > 0) {
        jumpTo(0);
      } else if (countEl) {
        countEl.textContent = '0/0';
      }
    }

    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(runSearch, 180);
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (marks.length === 0) runSearch();
        else jumpTo(activeIdx + (e.shiftKey ? -1 : 1));
      } else if (e.key === 'Escape') {
        input.value = '';
        clearHighlights();
        input.blur();
      }
    });

    if (prevBtn) prevBtn.addEventListener('click', function () { jumpTo(activeIdx - 1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { jumpTo(activeIdx + 1); });
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        input.value = '';
        clearHighlights();
      });
    }
  }

  /* ==========================================================================
     5. 知识点“已掌握”打卡按钮
     ========================================================================== */
  function setupMasteryButtons(pageId, kpCards) {
    if (kpCards.length === 0) return;
    var progressMap = getProgressMap();

    kpCards.forEach(function (card) {
      var kpId = card.getAttribute('data-kp-id');
      var header = card.querySelector('.kp-header');
      if (!header) {
        header = doc.createElement('div');
        header.className = 'kp-header';
        card.insertBefore(header, card.firstChild);
      }

      var btn = header.querySelector('.kp-check-btn');
      if (!btn) {
        btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'kp-check-btn';
        header.appendChild(btn);
      }

      function renderBtnState(done) {
        btn.classList.toggle('is-mastered', done);
        card.classList.toggle('is-mastered', done);
        btn.textContent = done ? '✓ 已掌握' : '○ 标记掌握';
        btn.setAttribute('aria-pressed', done ? 'true' : 'false');
      }

      renderBtnState(!!progressMap[kpId]);

      btn.addEventListener('click', function () {
        var map = getProgressMap();
        var next = !map[kpId];
        if (next) map[kpId] = true;
        else delete map[kpId];
        store.set(STORAGE_KEYS.progress, map);
        renderBtnState(next);
        updateAllProgressUI(pageId, kpCards);
      });
    });
  }

  function updateAllProgressUI(pageId, kpCards) {
    var progressMap = getProgressMap();

    if (kpCards.length > 0) {
      var done = 0;
      kpCards.forEach(function (card) {
        var kpId = card.getAttribute('data-kp-id');
        var isDone = !!progressMap[kpId];
        if (isDone) done++;
        var tocLink = doc.querySelector('.toc-link[data-toc-kp="' + kpId + '"]');
        if (tocLink) {
          var dot = tocLink.querySelector('.toc-dot');
          if (dot) dot.classList.toggle('is-done', isDone);
        }
      });

      var pct = Math.round((done / kpCards.length) * 100);
      var txt = doc.getElementById('topbar-progress-text');
      var fill = doc.getElementById('topbar-progress-fill');
      if (txt) txt.textContent = '已掌握 ' + done + ' / ' + kpCards.length;
      if (fill) fill.style.width = pct + '%';

      /* 同步侧边栏当前章徽章 */
      var navBadge = doc.querySelector('[data-nav-badge="' + pageId + '"]');
      if (navBadge) {
        navBadge.textContent = (done === kpCards.length ? '✓ ' : '') + done + '/' + kpCards.length;
        navBadge.classList.toggle('is-complete', done === kpCards.length);
      }
    }
  }

  /* ==========================================================================
     6. 背诵遮罩点击切换 (.cloze)
     ========================================================================== */
  function setupCloze() {
    doc.addEventListener('click', function (e) {
      if (!doc.body.classList.contains('recite-mode')) return;
      var cloze = e.target.closest('.cloze');
      if (cloze) {
        cloze.classList.toggle('revealed');
      }
    });
  }

  /* ==========================================================================
     7. 图片灯箱（点击放大、图注、上一张/下一张、Esc 关闭）
     ========================================================================== */
  function setupLightbox() {
    var imgs = Array.prototype.slice.call(doc.querySelectorAll('.figure-card img'));
    if (imgs.length === 0) return;

    var overlay = doc.createElement('div');
    overlay.className = 'lightbox-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML =
      '<div class="lightbox-stage"><img class="lightbox-img" id="lb-img" src="" alt=""></div>' +
      '<div class="lightbox-caption" id="lb-caption"></div>' +
      '<div class="lightbox-controls">' +
        '<button type="button" class="lightbox-btn" id="lb-prev">← 上一张</button>' +
        '<span class="lightbox-counter" id="lb-counter"></span>' +
        '<button type="button" class="lightbox-btn" id="lb-next">下一张 →</button>' +
        '<button type="button" class="lightbox-btn" id="lb-close">关闭 (Esc)</button>' +
      '</div>';
    doc.body.appendChild(overlay);

    var lbImg = doc.getElementById('lb-img');
    var lbCap = doc.getElementById('lb-caption');
    var lbCounter = doc.getElementById('lb-counter');
    var curIdx = 0;

    function show(idx) {
      curIdx = (idx + imgs.length) % imgs.length;
      var target = imgs[curIdx];
      lbImg.src = target.src;
      lbImg.alt = target.alt || '';
      var fig = target.closest('.figure-card');
      var capEl = fig ? fig.querySelector('figcaption') : null;
      lbCap.textContent = capEl ? capEl.textContent.trim() : (target.alt || '');
      lbCounter.textContent = (curIdx + 1) + ' / ' + imgs.length;
      overlay.classList.add('is-open');
    }

    function close() {
      overlay.classList.remove('is-open');
    }

    imgs.forEach(function (img, idx) {
      img.title = '点击放大查看高清插图';
      img.addEventListener('click', function () { show(idx); });
    });

    doc.getElementById('lb-prev').addEventListener('click', function () { show(curIdx - 1); });
    doc.getElementById('lb-next').addEventListener('click', function () { show(curIdx + 1); });
    doc.getElementById('lb-close').addEventListener('click', close);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });

    doc.addEventListener('keydown', function (e) {
      if (!overlay.classList.contains('is-open')) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') show(curIdx - 1);
      else if (e.key === 'ArrowRight') show(curIdx + 1);
    });
  }

  /* ==========================================================================
     8. 交互自测引擎 (#quiz：单选 / 多选 / 简答案例 + 得分栏 / 仅看错题 / 重置)
     ========================================================================== */
  function setupQuiz(pageId) {
    var section = doc.getElementById('quiz');
    if (!section) return;

    var items = Array.prototype.slice.call(section.querySelectorAll('.quiz-item'));
    if (items.length === 0) return;

    var onlyWrong = false;

    /* 注入工具栏 */
    var toolbar = doc.createElement('div');
    toolbar.className = 'quiz-toolbar';
    toolbar.innerHTML =
      '<div class="quiz-score-text" id="quiz-score-text">共 ' + items.length + ' 题</div>' +
      '<div class="quiz-toolbar-actions">' +
        '<button type="button" class="tb-btn" id="btn-quiz-only-wrong">仅看错题</button>' +
        '<button type="button" class="tb-btn" id="btn-quiz-reset">↺ 重置本题库</button>' +
      '</div>';

    var emptyNotice = doc.createElement('div');
    emptyNotice.className = 'quiz-empty-notice';
    emptyNotice.id = 'quiz-empty-notice';
    emptyNotice.textContent = '目前没有错题记录，继续保持！';

    var firstItem = items[0];
    section.insertBefore(toolbar, firstItem);
    section.insertBefore(emptyNotice, firstItem);

    function parseAnswerSet(ansStr) {
      return String(ansStr || '')
        .split(',')
        .map(function (s) { return s.trim().toUpperCase(); })
        .filter(Boolean)
        .sort();
    }

    function updateSummary() {
      var qMap = getQuizMap();
      var gradedTotal = 0;
      var answeredCount = 0;
      var correctCount = 0;
      var wrongCount = 0;

      items.forEach(function (item) {
        var qid = item.getAttribute('data-quiz-id');
        var type = (item.getAttribute('data-type') || 'single').toLowerCase();
        var rec = qMap[qid];
        if (type !== 'qa') gradedTotal++;

        var isWrong = false;
        if (rec) {
          answeredCount++;
          if (rec.correct === true) correctCount++;
          else if (rec.correct === false) {
            wrongCount++;
            isWrong = true;
          }
        }
        item.classList.toggle('is-hidden-by-filter', onlyWrong && !isWrong);
      });

      var scoreEl = doc.getElementById('quiz-score-text');
      if (scoreEl) {
        var acc = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
        scoreEl.textContent = '已答 ' + answeredCount + ' / ' + items.length + ' 题 · 正确 ' + correctCount + ' · 错题 ' + wrongCount + (answeredCount > 0 ? '（正确率 ' + acc + '%）' : '');
      }
      if (emptyNotice) {
        emptyNotice.style.display = (onlyWrong && wrongCount === 0) ? 'block' : 'none';
      }
    }

    items.forEach(function (item, idx) {
      var qid = item.getAttribute('data-quiz-id') || (pageId + '-q' + (idx + 1));
      item.setAttribute('data-quiz-id', qid);
      var type = (item.getAttribute('data-type') || 'single').toLowerCase();
      var correctSet = parseAnswerSet(item.getAttribute('data-answer'));
      var opts = Array.prototype.slice.call(item.querySelectorAll('.quiz-opt'));
      var feedback = item.querySelector('.quiz-feedback');

      /* 题型标签与状态头 */
      var head = doc.createElement('div');
      head.className = 'quiz-item-head';
      var typeLabel = type === 'multi' ? '多选题' : (type === 'qa' ? '简答 / 案例题' : '单选题');
      head.innerHTML = '<span class="quiz-type-tag">第 ' + (idx + 1) + ' 题 · ' + typeLabel + '</span>' +
        '<span class="quiz-status-tag" data-status-for="' + escapeHtml(qid) + '"></span>';
      item.insertBefore(head, item.firstChild);

      var statusSpan = head.querySelector('.quiz-status-tag');

      function applyGradedUI(chosenArr, isCorrect) {
        opts.forEach(function (btn) {
          var val = (btn.getAttribute('data-val') || '').trim().toUpperCase();
          var isRightOpt = correctSet.indexOf(val) !== -1;
          var isChosen = chosenArr.indexOf(val) !== -1;
          btn.disabled = true;
          btn.classList.remove('selected', 'is-correct', 'is-wrong', 'show-correct');
          if (isChosen && isRightOpt) btn.classList.add('is-correct');
          else if (isChosen && !isRightOpt) btn.classList.add('is-wrong');
          else if (!isChosen && isRightOpt) btn.classList.add('show-correct');
        });
        if (feedback) feedback.classList.add('visible');
        if (statusSpan) {
          statusSpan.textContent = isCorrect ? '✓ 回答正确' : '✗ 回答有误（正确答案：' + correctSet.join(', ') + '）';
          statusSpan.className = 'quiz-status-tag ' + (isCorrect ? 'is-correct' : 'is-wrong');
        }
      }

      if (type === 'single') {
        opts.forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (btn.disabled) return;
            var val = (btn.getAttribute('data-val') || '').trim().toUpperCase();
            var isCorrect = (correctSet.length === 1 && correctSet[0] === val);
            var qMap = getQuizMap();
            qMap[qid] = { chosen: [val], correct: isCorrect };
            store.set(STORAGE_KEYS.quiz, qMap);
            applyGradedUI([val], isCorrect);
            updateSummary();
          });
        });

        /* 恢复已答状态 */
        var saved = getQuizMap()[qid];
        if (saved && Array.isArray(saved.chosen)) {
          applyGradedUI(saved.chosen, !!saved.correct);
        }
      } else if (type === 'multi') {
        opts.forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (btn.disabled) return;
            btn.classList.toggle('selected');
          });
        });

        var actionsRow = doc.createElement('div');
        actionsRow.className = 'quiz-actions-row';
        var submitBtn = doc.createElement('button');
        submitBtn.type = 'button';
        submitBtn.className = 'quiz-submit-btn';
        submitBtn.textContent = '提交多选答案';
        actionsRow.appendChild(submitBtn);
        if (feedback && feedback.parentNode) {
          feedback.parentNode.insertBefore(actionsRow, feedback);
        } else {
          item.appendChild(actionsRow);
        }

        submitBtn.addEventListener('click', function () {
          var chosen = opts
            .filter(function (b) { return b.classList.contains('selected'); })
            .map(function (b) { return (b.getAttribute('data-val') || '').trim().toUpperCase(); })
            .sort();
          if (chosen.length === 0) {
            if (statusSpan) {
              statusSpan.textContent = '请先至少选择一个选项';
              statusSpan.className = 'quiz-status-tag is-wrong';
            }
            return;
          }
          var isCorrect = (chosen.join(',') === correctSet.join(','));
          var qMap = getQuizMap();
          qMap[qid] = { chosen: chosen, correct: isCorrect };
          store.set(STORAGE_KEYS.quiz, qMap);
          applyGradedUI(chosen, isCorrect);
          submitBtn.style.display = 'none';
          updateSummary();
        });

        var savedM = getQuizMap()[qid];
        if (savedM && Array.isArray(savedM.chosen)) {
          applyGradedUI(savedM.chosen, !!savedM.correct);
          submitBtn.style.display = 'none';
        }
      } else if (type === 'qa') {
        var qaRow = doc.createElement('div');
        qaRow.className = 'quiz-actions-row';
        var revealBtn = doc.createElement('button');
        revealBtn.type = 'button';
        revealBtn.className = 'quiz-reveal-btn';
        revealBtn.textContent = '查看参考答案与解析';

        var okBtn = doc.createElement('button');
        okBtn.type = 'button';
        okBtn.className = 'quiz-self-btn';
        okBtn.textContent = '✓ 我答对了';

        var wrongBtn = doc.createElement('button');
        wrongBtn.type = 'button';
        wrongBtn.className = 'quiz-self-btn';
        wrongBtn.textContent = '✗ 加入错题';

        qaRow.appendChild(revealBtn);
        qaRow.appendChild(okBtn);
        qaRow.appendChild(wrongBtn);

        if (feedback && feedback.parentNode) {
          feedback.parentNode.insertBefore(qaRow, feedback);
        } else {
          item.appendChild(qaRow);
        }

        function setQaState(correctVal) {
          okBtn.classList.toggle('is-ok-active', correctVal === true);
          wrongBtn.classList.toggle('is-wrong-active', correctVal === false);
          if (statusSpan) {
            if (correctVal === true) {
              statusSpan.textContent = '✓ 自评掌握';
              statusSpan.className = 'quiz-status-tag is-correct';
            } else if (correctVal === false) {
              statusSpan.textContent = '✗ 已标记错题';
              statusSpan.className = 'quiz-status-tag is-wrong';
            } else {
              statusSpan.textContent = '';
            }
          }
        }

        revealBtn.addEventListener('click', function () {
          if (!feedback) return;
          var shown = feedback.classList.toggle('visible');
          revealBtn.textContent = shown ? '收起参考答案' : '查看参考答案与解析';
        });

        okBtn.addEventListener('click', function () {
          var qMap = getQuizMap();
          qMap[qid] = { correct: true };
          store.set(STORAGE_KEYS.quiz, qMap);
          if (feedback) feedback.classList.add('visible');
          revealBtn.textContent = '收起参考答案';
          setQaState(true);
          updateSummary();
        });

        wrongBtn.addEventListener('click', function () {
          var qMap = getQuizMap();
          qMap[qid] = { correct: false };
          store.set(STORAGE_KEYS.quiz, qMap);
          if (feedback) feedback.classList.add('visible');
          revealBtn.textContent = '收起参考答案';
          setQaState(false);
          updateSummary();
        });

        var savedQ = getQuizMap()[qid];
        if (savedQ && typeof savedQ.correct === 'boolean') {
          setQaState(savedQ.correct);
        }
      }
    });

    /* 仅看错题 & 重置 */
    var onlyWrongBtn = doc.getElementById('btn-quiz-only-wrong');
    if (onlyWrongBtn) {
      onlyWrongBtn.addEventListener('click', function () {
        onlyWrong = !onlyWrong;
        onlyWrongBtn.classList.toggle('is-active', onlyWrong);
        updateSummary();
      });
    }

    var resetBtn = doc.getElementById('btn-quiz-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        var qMap = getQuizMap();
        items.forEach(function (item) {
          var qid = item.getAttribute('data-quiz-id');
          delete qMap[qid];
          item.querySelectorAll('.quiz-opt').forEach(function (b) {
            b.disabled = false;
            b.classList.remove('selected', 'is-correct', 'is-wrong', 'show-correct');
          });
          var fb = item.querySelector('.quiz-feedback');
          if (fb) fb.classList.remove('visible');
          var st = item.querySelector('.quiz-status-tag');
          if (st) { st.textContent = ''; st.className = 'quiz-status-tag'; }
          var sb = item.querySelector('.quiz-submit-btn');
          if (sb) sb.style.display = 'inline-flex';
          var rb = item.querySelector('.quiz-reveal-btn');
          if (rb) rb.textContent = '查看参考答案与解析';
          item.querySelectorAll('.quiz-self-btn').forEach(function (b) {
            b.classList.remove('is-ok-active', 'is-wrong-active');
          });
        });
        store.set(STORAGE_KEYS.quiz, qMap);
        onlyWrong = false;
        if (onlyWrongBtn) onlyWrongBtn.classList.remove('is-active');
        updateSummary();
      });
    }

    updateSummary();
  }

  /* ==========================================================================
     9. 底部上下章翻页 (#chapter-pager)
     ========================================================================== */
  function renderChapterPager(nav, pageId) {
    var pager = doc.getElementById('chapter-pager');
    if (!pager || !nav.pages || nav.pages.length === 0) return;

    var idx = -1;
    for (var i = 0; i < nav.pages.length; i++) {
      if (nav.pages[i].id === pageId) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return;

    var prev = idx > 0 ? nav.pages[idx - 1] : null;
    var next = idx < nav.pages.length - 1 ? nav.pages[idx + 1] : null;

    var prevHtml = prev
      ? '<a class="pager-card" href="' + escapeHtml(prev.file) + '">' +
          '<span class="pager-label">← 上一页</span>' +
          '<span class="pager-title">' + escapeHtml(prev.title) + '</span></a>'
      : '<div></div>';

    var homeHtml = '<a class="pager-card pager-home" href="index.html">' +
      '<span class="pager-label">总览中心</span>' +
      '<span class="pager-title">🏠 返回目录首页</span></a>';

    var nextHtml = next
      ? '<a class="pager-card pager-next" href="' + escapeHtml(next.file) + '">' +
          '<span class="pager-label">下一页 →</span>' +
          '<span class="pager-title">' + escapeHtml(next.title) + '</span></a>'
      : '<div></div>';

    pager.innerHTML = prevHtml + homeHtml + nextHtml;
  }

  /* ==========================================================================
     10. 首页进度仪表盘与离线全站检索 (index.html)
     ========================================================================== */
  function initHomePage(nav) {
    var progressMap = getProgressMap();
    var chapters = nav.pages.filter(function (p) { return p.isChapter; });

    /* 汇总各篇进度 */
    var stats = {
      all: { done: 0, total: 0 },
      parasite: { done: 0, total: 0 },
      micro: { done: 0, total: 0 }
    };

    chapters.forEach(function (ch) {
      var st = countMasteredForPage(ch.id, progressMap);
      stats.all.done += st.done;
      stats.all.total += st.total;
      if (ch.part === 'parasite') {
        stats.parasite.done += st.done;
        stats.parasite.total += st.total;
      } else {
        stats.micro.done += st.done;
        stats.micro.total += st.total;
      }

      /* 装饰首页章节卡片 */
      var card = doc.querySelector('[data-chapter-id="' + ch.id + '"]');
      if (card) {
        var holder = card.querySelector('.chapter-card-progress');
        if (!holder) {
          holder = doc.createElement('div');
          holder.className = 'chapter-card-progress';
          card.appendChild(holder);
        }
        var pct = st.total > 0 ? Math.round((st.done / st.total) * 100) : 0;
        holder.innerHTML =
          '<div style="display:flex;justify-content:space-between;margin-bottom:4px;">' +
            '<span>掌握进度</span><span>' + (st.total > 0 ? (st.done + ' / ' + st.total + ' (' + pct + '%)') : '未打开记录') + '</span>' +
          '</div>' +
          '<div class="stat-bar"><div class="stat-bar-fill" style="width:' + pct + '%"></div></div>';
      }
    });

    /* 渲染仪表盘容器 */
    var dash = doc.getElementById('home-progress-dashboard');
    if (dash) {
      var qMap = getQuizMap();
      var qAnswered = 0;
      var qCorrect = 0;
      for (var qk in qMap) {
        if (Object.prototype.hasOwnProperty.call(qMap, qk)) {
          qAnswered++;
          if (qMap[qk] && qMap[qk].correct) qCorrect++;
        }
      }

      var allPct = stats.all.total > 0 ? Math.round((stats.all.done / stats.all.total) * 100) : 0;
      var paraPct = stats.parasite.total > 0 ? Math.round((stats.parasite.done / stats.parasite.total) * 100) : 0;
      var microPct = stats.micro.total > 0 ? Math.round((stats.micro.done / stats.micro.total) * 100) : 0;
      var qAcc = qAnswered > 0 ? Math.round((qCorrect / qAnswered) * 100) : 0;

      dash.innerHTML =
        '<div class="dashboard-grid">' +
          '<div class="stat-card">' +
            '<div class="stat-label">全书知识点总掌握</div>' +
            '<div class="stat-value">' + stats.all.done + ' / ' + stats.all.total + '</div>' +
            '<div class="stat-bar"><div class="stat-bar-fill" style="width:' + allPct + '%"></div></div>' +
          '</div>' +
          '<div class="stat-card">' +
            '<div class="stat-label">医学寄生虫学（占卷面 40%）</div>' +
            '<div class="stat-value" style="color:var(--color-parasite)">' + paraPct + '%</div>' +
            '<div class="stat-bar"><div class="stat-bar-fill" style="width:' + paraPct + '%;background:var(--color-parasite)"></div></div>' +
          '</div>' +
          '<div class="stat-card">' +
            '<div class="stat-label">医学微生物学（占卷面 60%）</div>' +
            '<div class="stat-value" style="color:var(--color-bacteria)">' + microPct + '%</div>' +
            '<div class="stat-bar"><div class="stat-bar-fill" style="width:' + microPct + '%;background:var(--color-bacteria)"></div></div>' +
          '</div>' +
          '<div class="stat-card">' +
            '<div class="stat-label">全站自测题战绩</div>' +
            '<div class="stat-value">' + qCorrect + ' / ' + qAnswered + '</div>' +
            '<div class="stat-label">累计正确率：' + qAcc + '%</div>' +
          '</div>' +
        '</div>' +
        '<div style="text-align:right;margin-top:-0.6rem;margin-bottom:1.1rem;">' +
          '<button type="button" class="tb-btn" id="btn-clear-all-storage">🗑 清空本地打卡与做题记录</button>' +
        '</div>';

      var clearAllBtn = doc.getElementById('btn-clear-all-storage');
      if (clearAllBtn) {
        clearAllBtn.addEventListener('click', function () {
          if (!global.confirm('确定清空本机保存的所有知识点打卡与自测记录吗？')) return;
          store.remove(STORAGE_KEYS.progress);
          store.remove(STORAGE_KEYS.quiz);
          global.location.reload();
        });
      }
    }

    /* 全站离线检索（读取 window.REVIEW_SEARCH_INDEX） */
    var searchInput = doc.getElementById('global-search-input');
    var resultsBox = doc.getElementById('global-search-results');
    if (searchInput && resultsBox) {
      var partFilter = 'all';
      var filterBtns = doc.querySelectorAll('[data-global-part]');
      filterBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          partFilter = btn.getAttribute('data-global-part') || 'all';
          filterBtns.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
          doGlobalSearch();
        });
      });

      function doGlobalSearch() {
        var idx = global.REVIEW_SEARCH_INDEX;
        var q = searchInput.value.trim();
        if (!q) {
          resultsBox.innerHTML = '';
          return;
        }
        if (!idx || !Array.isArray(idx.items)) {
          resultsBox.innerHTML = '<div class="search-result-snippet">离线检索索引尚未构建（请先运行 validate_review.py --build-index）。</div>';
          return;
        }
        var tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
        var hits = [];
        for (var i = 0; i < idx.items.length; i++) {
          var item = idx.items[i];
          if (partFilter !== 'all' && item.part !== partFilter) continue;
          var haystack = (item.chapterTitle + ' ' + item.title + ' ' + (item.snippet || '') + ' ' + (item.tags || '')).toLowerCase();
          var ok = true;
          var score = 0;
          for (var t = 0; t < tokens.length; t++) {
            var tk = tokens[t];
            if (haystack.indexOf(tk) === -1) {
              ok = false;
              break;
            }
            if ((item.title || '').toLowerCase().indexOf(tk) !== -1) score += 3;
            else score += 1;
          }
          if (ok) hits.push({ item: item, score: score });
        }

        hits.sort(function (a, b) { return b.score - a.score; });
        var topHits = hits.slice(0, 30);

        if (topHits.length === 0) {
          resultsBox.innerHTML = '<div class="search-result-snippet">未检索到与「' + escapeHtml(q) + '」匹配的知识点或易错点。</div>';
          return;
        }

        var re = new RegExp('(' + tokens.map(escapeRegExp).join('|') + ')', 'gi');
        var html = '<div class="filter-status" style="margin-bottom:0.4rem;">共命中 ' + hits.length + ' 条结果（展示前 ' + topHits.length + ' 条）</div>';
        topHits.forEach(function (h) {
          var it = h.item;
          var href = it.file + (it.anchor ? '#' + it.anchor : '');
          var hlTitle = escapeHtml(it.title).replace(re, '<mark class="search-hl">$1</mark>');
          var hlSnippet = escapeHtml(it.snippet || '').replace(re, '<mark class="search-hl">$1</mark>');
          html += '<a class="search-result-item" href="' + escapeHtml(href) + '">' +
            '<div class="search-result-meta">' + escapeHtml(it.chapterTitle) + (it.kind ? ' · ' + escapeHtml(it.kind) : '') + '</div>' +
            '<div class="search-result-title">' + hlTitle + '</div>' +
            (hlSnippet ? '<div class="search-result-snippet">' + hlSnippet + '</div>' : '') +
          '</a>';
        });
        resultsBox.innerHTML = html;
      }

      searchInput.addEventListener('input', doGlobalSearch);
    }
  }

  /* ==========================================================================
     11. 打印前自动展开 <details>，打印后还原；快捷键 R / S
     ========================================================================== */
  function setupPrintDetailsExpand() {
    var closedBeforePrint = [];
    global.addEventListener('beforeprint', function () {
      closedBeforePrint = [];
      doc.querySelectorAll('main details:not([open])').forEach(function (d) {
        closedBeforePrint.push(d);
        d.open = true;
      });
    });
    global.addEventListener('afterprint', function () {
      closedBeforePrint.forEach(function (d) { d.open = false; });
      closedBeforePrint = [];
    });
  }

  function setupKeyboardShortcuts() {
    doc.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
        return;
      }
      var k = (e.key || '').toLowerCase();
      if (k === 'r') {
        if (doc.getElementById('btn-recite-toggle')) {
          e.preventDefault();
          toggleReciteMode();
        }
      } else if (k === 's') {
        if (doc.getElementById('btn-source-toggle')) {
          e.preventDefault();
          toggleSources();
        }
      }
    });
  }
})(window, document);
