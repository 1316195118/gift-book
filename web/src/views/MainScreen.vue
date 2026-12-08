<template>
  <div
    id="app-container"
    :class="{ [`mobile-view-${mobileTab}`]: pwaAppMode, 'mobile-more-open': pwaAppMode && mobileMoreOpen }"
  >
    <div id="main-screen" :class="{ 'main-locked': st.locked }">
      <header class="main-header">
        <div class="main-header-main">
          <button v-if="pwaAppMode" class="main-back" type="button" @click="goHome" aria-label="返回首页">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m14.5 5-7 7 7 7" />
            </svg>
            <span>返回</span>
          </button>
          <button v-else class="main-back" type="button" @click="goHome" aria-label="返回首页">返回</button>
          <div class="main-title-block">
            <div class="relative">
              <button
                ref="eventSwitchButton"
                type="button"
                class="event-switch"
                :aria-expanded="dropdownOpen"
                :aria-label="`账簿操作：${st.currentEvent?.name || '当前账簿'}`"
                aria-haspopup="menu"
                aria-controls="event-menu"
                @click.stop="toggleEventMenu"
                @keydown.down.prevent="openEventMenu('first')"
                @keydown.up.prevent="openEventMenu('last')"
              >
                <span>{{ st.currentEvent?.name }}</span>
                <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" clip-rule="evenodd" /></svg>
              </button>
              <div v-if="dropdownOpen" ref="eventMenu" id="event-menu" class="event-menu" role="menu" aria-label="账簿操作" @keydown="onEventMenuKeydown">
                <button type="button" role="menuitem" tabindex="-1" @click.prevent="menu('switch')">切换或新建账簿</button>
                <button type="button" role="menuitem" tabindex="-1" @click.prevent="menu('edit')">账簿设置</button>
                <div class="event-menu-separator" role="separator"></div>
                <button type="button" role="menuitem" tabindex="-1" class="is-danger" @click.prevent="menu('delete')">删除账簿</button>
              </div>
            </div>
            <p class="main-sub">{{ eventSub }}</p>
          </div>
        </div>

        <div class="main-header-right">
          <!-- 只有真有积压时才出现「待同步」。网络与版本这类诊断读数搬进了
               「设置 → 本机与关于」：平时它们既不影响操作，又占了标题旁一行。 -->
          <div v-if="queueCount" class="main-status">
            <button id="queue-chip" type="button" class="queue-chip" @click="showQueueModal">
              <span class="queue-chip-label">待同步 </span><span>{{ queueCount }} 条</span>
            </button>
          </div>
          <!-- 十个入口分两组：当场要点的五个做卡片，偶尔才用的五个只留图标和字。
               两排一样粗的格子等于没有排序，收掉第二排的描边之后才读得出一主一次。 -->
          <div
            id="mobile-tools-panel"
            ref="mobileToolsPanel"
            class="main-tools"
            :class="{ 'is-mobile-open': mobileMoreOpen }"
            :role="mobileMoreOpen ? 'dialog' : undefined"
            :aria-modal="mobileMoreOpen ? 'true' : undefined"
            :aria-label="mobileMoreOpen ? '更多工具' : undefined"
            @click="onMobileToolAction"
            @keydown="onMobileToolsKeydown"
          >
            <div v-if="pwaAppMode" class="mobile-tools-head">
              <div>
                <strong>更多工具</strong>
                <span>统计、导出、扫描与账簿设置</span>
              </div>
              <button ref="mobileToolsClose" type="button" class="mobile-tools-close" aria-label="关闭更多工具" @click="closeMobileTools(true)">关闭</button>
            </div>
            <div class="main-tool-group" role="group" aria-label="常用工具">
              <span v-if="pwaAppMode" class="mobile-tool-group-title" aria-hidden="true">现场操作</span>
              <button id="qr-show-btn" class="main-tool" type="button" title="展示或上传收款码" @click="showQr">收款码</button>
              <button id="review-btn" class="main-tool" type="button" title="核对金额、同名、大额与低置信度记录" @click="openReviewQueue">
                核对<span v-if="reviewCount" class="main-tool-badge">{{ reviewCount > 99 ? '99+' : reviewCount }}</span>
              </button>
              <button id="stats-btn" class="main-tool" type="button" title="金额、人数与分类汇总" @click="openStats">统计</button>
              <button id="print-btn" class="main-tool" type="button" :title="`打印${copy.bookTitle}（可选字号与页边距）`" @click="openPrint">打印</button>
              <button id="export-btn" class="main-tool main-tool-primary" type="button" title="导出 Excel / PDF / Word" @click="openExport">导出</button>
            </div>
            <div class="main-tool-group is-secondary" role="group" aria-label="更多工具">
              <span v-if="pwaAppMode" class="mobile-tool-group-title" aria-hidden="true">账簿与资料</span>
              <button id="ocr-btn" class="main-tool" type="button" :disabled="!st.ocrAvailable || readOnly" :title="st.ocrAvailable ? `扫描${copy.bookTitle}` : '当前部署未内置 OCR'" @click="openOcr">{{ canReturn ? '扫描礼簿' : '扫描' }}</button>
              <button v-if="canUseGuestProfiles" id="guest-profile-btn" class="main-tool" type="button" title="查看来宾在本会话已解锁账簿中的往来" @click="openGuestProfiles">档案</button>
              <button type="button" class="main-tool large-text-toggle" :aria-pressed="st.largeText" @click="onToggleLargeText">{{ st.largeText ? '标准' : '大字' }}</button>
              <button id="settings-tool-btn" class="main-tool" type="button" title="账簿设置：名称、时间、每页行数" @click="openSettings()">设置</button>
              <button id="lock-btn" class="main-tool" type="button" title="暂时锁定录入与修改" @click="onToggleLock">{{ st.locked ? '解锁' : '锁定' }}</button>
            </div>
          </div>
          <button v-if="pwaAppMode" id="settings-btn" type="button" class="mobile-header-settings" aria-label="账簿设置" title="账簿设置" @click="openSettings()">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
            </svg>
          </button>
          <button
            v-if="pwaAppMode"
            id="mobile-more-btn"
            ref="mobileMoreButton"
            type="button"
            class="mobile-header-settings mobile-header-more"
            aria-label="更多工具"
            title="更多工具"
            :aria-expanded="mobileMoreOpen"
            aria-controls="mobile-tools-panel"
            @click="toggleMobileTools"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="5" cy="12" r="1.7" />
              <circle cx="12" cy="12" r="1.7" />
              <circle cx="19" cy="12" r="1.7" />
            </svg>
            <i v-if="reviewCount" class="mobile-header-badge" aria-hidden="true"></i>
          </button>
        </div>
      </header>

      <div v-if="st.locked" class="lock-banner">
        <span>账簿已锁定，录入与修改已暂停。</span>
        <button id="unlock-btn" type="button" @click="onToggleLock">解锁</button>
      </div>
      <div v-else-if="isArchived()" class="gb-readonly-banner" role="status">
        <span>这本账簿已结簿归档，只能查看、统计与导出；如需继续登记，请到「设置 → 结簿归档」解除。</span>
      </div>

      <div v-if="st.syncMessage" class="sync-status" :class="{ 'sync-error': st.syncIsError }" role="status">
        <span>{{ st.syncMessage }}</span>
        <button id="retry-sync-btn" type="button" @click="onRetrySync">重试同步</button>
      </div>

      <div class="ledger-layout">
        <section id="entry-panel" class="entry-panel" :aria-label="copy.entryTitle">
          <div class="entry-heading">
            <h2>
              <span>{{ copy.entryTitle }}</span>
              <span v-if="queueCount" id="entry-pending" class="entry-pending"><i aria-hidden="true"></i>待同步<b>{{ queueCount }}</b></span>
            </h2>
            <div class="entry-heading-meta">
              <p>{{ copy.entrySub }}</p>
              <div class="entry-heading-actions">
                <button type="button" class="operator-chip" title="切换本次录入与修改的操作人" @click="chooseOperator">
                  <span aria-hidden="true"></span>操作人 · {{ operatorName }}
                </button>
                <span
                  class="gb-hint entry-shortcuts-hint"
                  data-hint="Enter 核对并提交 · 备注中 Shift + Enter 换行 · Alt + S 跳过 · Alt + N 回到姓名 · / 查找 · ←/→ 翻页"
                  aria-label="查看录入快捷键"
                  role="note"
                  tabindex="0"
                >?</span>
              </div>
            </div>
          </div>

          <form id="add-gift-form" @submit.prevent="onSubmit" @keydown.alt.s.prevent="onBlank" autocomplete="off">
            <div class="entry-field">
              <label for="guest-name">{{ copy.nameLabel }} <span class="field-counter">{{ entry.name.length }}/20</span></label>
              <div class="field-shell">
                <svg class="field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.6" /><path d="M4.8 19.5c.9-3.4 3.7-5.3 7.2-5.3s6.3 1.9 7.2 5.3" /></svg>
                <input
                  v-model="entry.name"
                  type="text"
                  id="guest-name"
                  :placeholder="copy.namePlaceholder"
                  required
                  maxlength="20"
                  autocomplete="off"
                  autocapitalize="off"
                  autocorrect="off"
                  spellcheck="false"
                  enterkeyhint="next"
                  :disabled="readOnly"
                />
              </div>
            </div>

            <div class="entry-field">
              <label for="gift-amount">{{ copy.amountLabel }} <small>人民币 / 元</small></label>
              <div class="field-shell">
                <input v-model="entry.amount" type="number" id="gift-amount" data-suffix="元" placeholder="0.00" required min="0" max="1000000" step="0.01" inputmode="decimal" enterkeyhint="done" :disabled="readOnly" />
                <span class="field-suffix">元</span>
              </div>
              <div class="amount-quick" aria-label="常用金额">
                <button v-for="quick in [100, 200, 500, 1000]" :key="quick" type="button" :disabled="readOnly" @click="entry.amount = String(quick)">{{ quick }}</button>
              </div>
              <div class="amount-chinese-preview" :class="{ 'is-filled': hasAmount }" aria-live="polite">{{ amountText }}</div>
            </div>

            <div class="entry-fold-row">
              <button v-if="hiddenFieldCount" type="button" class="entry-more-toggle" :aria-expanded="entryMore" @click="toggleEntryMore">
                <span>{{ entryMore ? '收起' : '展开' }}更多选项</span><small>{{ foldSummary }}</small>
              </button>
              <button type="button" class="entry-fields-btn" title="选择哪些字段显示在常用区" @click="openFieldPicker">字段</button>
            </div>
            <div v-fold="entryMore || entryShow.type" class="entry-field entry-payment">
              <label>收款方式</label>
              <div class="payment-options">
                <label v-for="option in PAYMENT_OPTIONS" :key="option">
                  <input v-model="entry.type" type="radio" name="payment-type" :value="option" :disabled="readOnly" /><span>{{ option }}</span>
                </label>
              </div>
            </div>

            <div v-fold="entryMore || entryShow.relation" class="entry-field entry-relation">
              <label>关系 <small>选填 · 用于分类汇总</small></label>
              <div class="payment-options">
                <label>
                  <input v-model="entry.relation" type="radio" name="gift-relation" value="" :disabled="readOnly" /><span>未分类</span>
                </label>
                <label v-for="option in RELATION_OPTIONS" :key="option">
                  <input v-model="entry.relation" type="radio" name="gift-relation" :value="option" :disabled="readOnly" /><span>{{ option }}</span>
                </label>
              </div>
            </div>

            <div v-fold="entryMore || entryShow.remarks" class="entry-field entry-remarks">
              <label for="remarks">备注 <small>选填 · {{ entry.remarks.length }}/4000</small></label>
              <textarea v-model="entry.remarks" id="remarks" :placeholder="copy.remarksPlaceholder" rows="1" maxlength="4000" :disabled="readOnly"></textarea>
            </div>

            <div class="entry-submit-row">
              <button type="submit" id="submit-gift-btn" :disabled="readOnly">确认录入</button>
              <button type="button" id="submit-blank-btn" class="gb-blank-btn" :disabled="readOnly" title="占位一行，之后可以原位补录（Alt+S）" @click="onBlank">空白 / 跳过</button>
            </div>
          </form>
        </section>

        <section id="book-panel" class="book-panel" :aria-label="copy.bookTitle + '与汇总'">
          <form class="book-search" @submit.prevent="onSearch">
            <div class="search-field">
              <div class="field-shell">
                <svg class="field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
                <input
                  ref="searchNameInput"
                  v-model="searchName"
                  type="search"
                  id="search-name"
                  aria-label="按姓名查找"
                  placeholder="按姓氏或全名查找"
                  autocomplete="off"
                  autocapitalize="off"
                  autocorrect="off"
                  spellcheck="false"
                  enterkeyhint="search"
                />
              </div>
            </div>
            <div class="search-field search-field-amount">
              <div class="field-shell">
                <input v-model="searchAmount" type="text" id="search-amount" aria-label="按金额或金额区间查找" placeholder="金额/区间" inputmode="decimal" autocomplete="off" enterkeyhint="search" />
                <span class="field-suffix">元</span>
              </div>
            </div>
            <button type="button" class="search-filter-toggle" aria-controls="search-filter-panel" :aria-expanded="searchFilterOpen" @click="searchFilterOpen = !searchFilterOpen">筛选</button>
            <button id="search-top-btn" type="submit">查找</button>
            <button id="batch-note-btn" type="button" @click="batchNote">批量备注</button>
          </form>
          <div v-fold="searchFilterOpen" id="search-filter-panel" class="search-filter-panel">
            <label>关系
              <select v-model="searchRelation">
                <option value="">全部</option>
                <option v-for="rel in RELATION_OPTIONS" :key="rel" :value="rel">{{ rel }}</option>
              </select>
            </label>
            <label>收款方式
              <select v-model="searchType">
                <option value="">全部</option>
                <option v-for="t in ['现金', '支付宝', '微信', '其他']" :key="t" :value="t">{{ t }}</option>
              </select>
            </label>
            <label v-if="canReturn" class="search-flag" title="只看还没有回礼的记录"><input v-model="searchUnreturned" type="checkbox" />只看未回礼</label>
            <small>金额可填区间，如 100-500</small>
          </div>

          <div class="ledger-summary" aria-live="polite" :aria-busy="!st.giftsLoaded">
            <div class="summary-card primary"><span>{{ copy.totalLabel }}</span><span :class="{ 'summary-loading-value': !st.giftsLoaded }">{{ st.giftsLoaded ? formatCurrency(displayTotal) : '读取中…' }}</span></div>
            <div class="summary-card"><span>{{ copy.giversLabel }}</span><span :class="{ 'summary-loading-value': !st.giftsLoaded }">{{ st.giftsLoaded ? stats.totalGivers : '读取中…' }}</span><small v-if="st.giftsLoaded" class="summary-sub">{{ stats.recordCount }} 笔 · 人均{{ copy.recordNoun }} {{ formatCurrency(stats.average) }}</small></div>
            <div v-if="pages > 1" class="summary-card"><span>本页小计 / 元</span><span>{{ formatCurrency(subtotal) }}</span></div>
          </div>

          <div class="gift-book-frame">
            <div class="book-topline">
              <div class="book-caption">
                <h2>{{ copy.bookTitle }}</h2>
                <p>传统竖排 · 数字留痕</p>
              </div>
              <div v-if="st.giftsLoaded && st.gifts.length" class="book-navigation">
                <button class="page-edge" type="button" aria-label="第一页" title="第一页（Home）" :disabled="st.currentPage <= 1" @click="jumpPage(1)">«</button>
                <button id="prev-page-btn" type="button" aria-label="上一页" title="上一页（←）" :disabled="st.currentPage <= 1" @click="pageBy(-1)">‹</button>
                <button type="button" class="book-page-label" title="点击输入页码" @click="startPageEdit">
                  <span>第 {{ st.currentPage }} / {{ pages }} 页</span>
                  <small v-if="pageRange">{{ pageRange.from }}–{{ pageRange.to }} 条</small>
                </button>
                <input v-if="pageEditing" id="page-jump" ref="pageJumpInput" v-model.number="pageInput" class="page-jump" type="number" min="1" :max="pages" inputmode="numeric" aria-label="跳转到页码" @keydown.enter.prevent="jumpToInput" @keydown.esc.prevent="cancelPageEdit" @blur="finishPageEdit" />
                <button v-if="pageEditing" type="button" class="page-jump-btn" aria-label="跳转" @mousedown.prevent @click="jumpToInput">跳</button>
                <button id="next-page-btn" type="button" aria-label="下一页" title="下一页（→）" :disabled="st.currentPage >= pages" @click="pageBy(1)">›</button>
                <button class="page-edge" type="button" aria-label="最后一页" title="最后一页（End）" :disabled="st.currentPage >= pages" @click="jumpPage(pages)">»</button>
              </div>
            </div>
            <div v-if="st.currentEvent && !st.giftsLoaded" class="book-skeleton" aria-busy="true" aria-label="正在加载礼簿">
              <div class="book-loading-copy" role="status" aria-live="polite">
                <strong>{{ st.ledgerLoadStage || '正在读取礼簿' }}</strong>
                <span v-if="st.ledgerLoadProgress !== null">{{ st.ledgerLoadProgress }}%</span>
                <small v-if="isPreparingKey">密钥只在本机计算；同一标签页内只需准备一次。</small>
              </div>
              <div
                v-if="st.ledgerLoadProgress !== null"
                class="book-loading-progress"
                role="progressbar"
                :aria-valuenow="st.ledgerLoadProgress"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="st.ledgerLoadStage || '正在读取礼簿'"
              >
                <i :style="{ width: `${Math.max(2, st.ledgerLoadProgress)}%` }"></i>
              </div>
              <div class="sk-block"><i class="sk-line w60"></i><i class="sk-line w40"></i><i class="sk-line w80"></i></div>
              <div class="sk-grid"><i v-for="n in 8" :key="n" class="sk-cell"></i></div>
            </div>
            <div v-if="st.giftsLoaded && !st.gifts.length" class="book-empty">这本账簿还没有记录，从左边录入第一笔吧。</div>
            <div v-else-if="st.giftsLoaded && !pageRange" class="book-empty">这一页没有记录。<button type="button" class="gb-link-btn" @click="jumpPage(1)">回到第一页</button></div>
            <div v-if="st.giftsLoaded && pageRange" class="book-scroll" tabindex="0" aria-label="礼簿明细，可横向滚动">
              <div id="gift-book-content" v-html="book"></div>
            </div>
            <p class="book-note">{{ copy.bookNote }}</p>
          </div>
        </section>
      </div>
    </div>

    <button v-if="pwaAppMode && mobileMoreOpen" type="button" class="mobile-tools-backdrop" aria-label="关闭更多工具" @click="closeMobileTools(true)"></button>

    <!-- 手机端主导航：把录入、查找和账页拆成三个明确视图，低频工具收进「更多」。 -->
    <nav v-if="pwaAppMode" class="mobile-app-nav" aria-label="账簿主导航">
      <button
        id="mobile-tab-entry"
        type="button"
        class="mobile-app-tab"
        :class="{ 'is-active': mobileTab === 'entry' }"
        :aria-current="mobileTab === 'entry' ? 'page' : undefined"
        aria-controls="entry-panel"
        @click="setMobileTab('entry')"
      >
        <span class="mobile-app-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z" /><path d="M12 8v8M8 12h8" /></svg>
        </span>
        <span>录入</span>
      </button>
      <button
        id="mobile-tab-query"
        type="button"
        class="mobile-app-tab"
        :class="{ 'is-active': mobileTab === 'query' }"
        :aria-current="mobileTab === 'query' ? 'page' : undefined"
        aria-controls="book-panel"
        @click="setMobileTab('query')"
      >
        <span class="mobile-app-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10.8" cy="10.8" r="6.3" /><path d="m15.5 15.5 4 4" /></svg>
        </span>
        <span>查询</span>
      </button>
      <button
        id="mobile-tab-ledger"
        type="button"
        class="mobile-app-tab"
        :class="{ 'is-active': mobileTab === 'ledger' }"
        :aria-current="mobileTab === 'ledger' ? 'page' : undefined"
        aria-controls="book-panel"
        @click="setMobileTab('ledger')"
      >
        <span class="mobile-app-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17z" /><path d="M5 17.2A2.3 2.3 0 0 1 7.3 15H19M9 8h6M9 11h4" /></svg>
        </span>
        <span>账页</span>
      </button>
    </nav>

    <!-- 普通手机浏览器继续使用原来的快速跳转，不套用 PWA 的三视图外壳。 -->
    <div v-if="!pwaAppMode" class="mobile-jump" aria-label="快速跳转">
      <button type="button" @click="scrollToSection('entry')">录入</button>
      <button type="button" @click="scrollToSection('book')">礼簿</button>
    </div>

    <!-- 录入回执：手机端礼簿在表单上方，记完一笔看不到更新；这条浮在底部，可一键回礼簿定位。 -->
    <div v-if="receiptVisible && recentEntry.name" id="entry-receipt" class="entry-receipt" role="status">
      <span class="entry-receipt-dot" aria-hidden="true"></span>
      <span class="entry-receipt-text">已录入 <b>{{ recentEntry.name }}</b> · {{ formatCurrency(recentEntry.amount) }}</span>
      <button type="button" class="entry-receipt-link" @click="revealRecent">在礼簿中查看</button>
      <button type="button" class="entry-receipt-close" aria-label="关闭提示" @click="receiptVisible = false">×</button>
    </div>

    <!-- 锁定时整页磨砂遮罩：防止路过的人看到礼金内容 -->
    <div v-if="st.locked" class="lock-veil" role="dialog" aria-modal="true" aria-label="账簿已锁定">
      <div class="lock-veil-card">
        <div class="lock-veil-seal" aria-hidden="true">锁</div>
        <h3>账簿已锁定</h3>
        <p>内容已隐藏。输入管理密码即可解锁。</p>
        <form v-if="currentEvent?.hasPassword" @submit.prevent="onUnlockSubmit">
          <input v-model="unlockPassword" type="password" placeholder="管理密码" autocomplete="current-password" />
          <div v-if="unlockError" class="lock-veil-error" role="alert">{{ unlockError }}</div>
          <button type="submit" class="themed-button-primary" :disabled="unlocking">{{ unlocking ? '解锁中…' : '解锁账簿' }}</button>
        </form>
        <button v-else type="button" class="themed-button-primary" @click="onToggleLock">解锁账簿</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, reactive, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { state as st, updateSessionEvent } from '../store.js'
import { api } from '../lib/api.js'
import { openModal } from '../lib/modal.js'
import { categoryForEvent, copyOf, isHumanLedgerEvent } from '../lib/content.js'
import { formatCurrency, formatDate } from '../lib/crypto.js'
import { showHome, syncEventTotal, loadGiftsForCurrentEvent, loadEvents, setSyncStatus } from '../bootstrap.js'
import { toggleLargeText, verifyLedgerPassword } from '../lib/actions.js'
import { writeLocked } from '../lib/prefs.js'
import { startRealtime, stopRealtime } from '../lib/realtime.js'
import { netState as net } from '../lib/network.js'
import { queueFor, clearAllLedgerCaches } from '../lib/offline.js'
import { pulse, afterPaint } from '../lib/feedback.js'
import { playPage } from '../lib/sound.js'
import {
  PAYMENT_OPTIONS, RELATION_OPTIONS, entry, resetEntry, bookMarkup, computeStats, pageItems,
  totalPages, amountPreview, submitGift, submitBlank, batchNote, runSearch, openGiftDetails, showQueueModal,
  openStats, openExport, openPrint, openSettings, openOcr, toggleLedgerLock, showQrDialog,
} from '../lib/ledger-view.js'
import { focusGiftRow } from '../lib/ledger-actions.js'
import { recentEntry } from '../lib/recent-entry.js'
import { isArchived } from '../lib/archive.js'
import { pageRangeFor } from '../lib/page-size.js'
import { openGuestProfiles, openReviewQueue } from '../lib/insights.js'
import { buildReviewQueue, filterReviewed } from '../lib/review-queue.js'
import { currentOperator, openOperatorPicker } from '../lib/operator.js'
import { isPwaAppMode } from '../lib/install.js'

const dropdownOpen = ref(false)
const eventSwitchButton = ref(null)
const eventMenu = ref(null)
const pwaAppMode = isPwaAppMode()
const mobileTab = ref('entry')
const mobileMoreOpen = ref(false)
const mobileToolsPanel = ref(null)
const mobileToolsClose = ref(null)
const mobileMoreButton = ref(null)
const searchNameInput = ref(null)
const searchName = ref('')
const searchAmount = ref('')
const searchRelation = ref('')
const searchType = ref('')
const searchFilterOpen = ref(false)
const searchUnreturned = ref(false)
const operatorName = ref(currentOperator(st.family?.id))
const reviewTick = ref(0)

// 打开手机「更多工具」抽屉，并把焦点移到关闭按钮。
async function openMobileTools() {
  mobileMoreOpen.value = true
  await nextTick()
  mobileToolsClose.value?.focus({ preventScroll: true })
}

// 关闭手机工具抽屉，并可按需把焦点还给「更多」入口。
function closeMobileTools(restoreFocus = false) {
  mobileMoreOpen.value = false
  if (restoreFocus) mobileMoreButton.value?.focus({ preventScroll: true })
}

// 在「更多」入口和工具抽屉之间切换。
function toggleMobileTools() {
  if (mobileMoreOpen.value) closeMobileTools(true)
  else void openMobileTools()
}

// 切换手机主导航，并在进入查询时直接聚焦姓名搜索框。
async function setMobileTab(tab) {
  closeMobileTools(false)
  mobileTab.value = tab
  await nextTick()
  if (tab === 'query') searchNameInput.value?.focus({ preventScroll: true })
  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
}

// 点击抽屉里的业务按钮后先收起抽屉，让后续弹窗独占界面。
function onMobileToolAction(event) {
  if (event.target.closest?.('.main-tool')) closeMobileTools(false)
}

// 让工具抽屉的键盘焦点在内部循环，Esc 可关闭并回到「更多」。
function onMobileToolsKeydown(event) {
  if (!mobileMoreOpen.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeMobileTools(true)
    return
  }
  if (event.key !== 'Tab') return
  const focusable = [...(mobileToolsPanel.value?.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])') || [])]
    .filter((element) => element.getClientRects().length > 0)
  if (!focusable.length) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}
const ENTRY_SHOW_KEY = 'gb-entry-show'
// 读取录入区各可选字段的显示偏好，损坏时回到全部显示。
function readEntryShow() {
  try {
    const value = JSON.parse(localStorage.getItem(ENTRY_SHOW_KEY) || '{}')
    return { type: Boolean(value.type), relation: Boolean(value.relation), remarks: Boolean(value.remarks) }
  } catch {
    return { type: false, relation: false, remarks: false }
  }
}
const entryShow = reactive(readEntryShow())
const hiddenFieldCount = computed(() => [entryShow.type, entryShow.relation, entryShow.remarks].filter(Boolean).length === 3 ? 0 : 1)
const foldSummary = computed(() => {
  const hidden = []
  if (!entryShow.type) hidden.push('收款方式')
  if (!entryShow.relation) hidden.push('关系')
  if (!entryShow.remarks) hidden.push('备注')
  return hidden.length === 3 ? '收款方式 · 关系 · 备注' : hidden.length ? `折叠：${hidden.join(' · ')}` : '全部常用'
})
// 打开录入常用字段选择器。
function openFieldPicker() {
  const fields = [['type', '收款方式'], ['relation', '关系'], ['remarks', '备注']]
  const html = `
    <div class="gb-field-picker">
      <p class="gb-picker-intro">勾选的字段直接显示在录入表单里，未勾选的收进「更多选项」。选择保存在本机。</p>
      ${fields.map(([key, label]) => `<label class="gb-field-row"><input type="checkbox" ${entryShow[key] ? 'checked' : ''} data-field="${key}" /><span>${label}</span></label>`).join('')}
    </div>`
  openModal('录入字段', { type: 'html', html }, [
    { text: '取消', class: 'modal-btn-ghost' },
    {
      text: '保存',
      class: 'modal-btn-primary',
      // 保存用户勾选的常用字段并刷新录入区布局。
      handler: () => {
        document.querySelectorAll('[data-field]').forEach((box) => {
          const key = box.dataset.field
          if (key) entryShow[key] = box.checked
        })
        try { localStorage.setItem(ENTRY_SHOW_KEY, JSON.stringify(entryShow)) } catch { /* 隐私模式忽略 */ }
      },
    },
  ], { dismissable: true })
}

const ENTRY_MORE_KEY = 'gb-entry-more'
// 读取「更多字段」是否展开的本机偏好。
function readEntryMorePref() {
  try { return localStorage.getItem(ENTRY_MORE_KEY) === '1' } catch { return false }
}
const entryMore = ref(readEntryMorePref())
// 展开或收起录入区的更多字段。
function toggleEntryMore() {
  entryMore.value = !entryMore.value
  try { localStorage.setItem(ENTRY_MORE_KEY, entryMore.value ? '1' : '0') } catch { /* 隐私模式忽略 */ }
}

// 录入回执只在刚记完的一小段时间里出现，避免常驻挡视线。
const receiptVisible = ref(false)
let receiptTimer = 0
watch(
  () => recentEntry.at,
  (at) => {
    clearTimeout(receiptTimer)
    if (!at || !recentEntry.name) {
      receiptVisible.value = false
      return
    }
    receiptVisible.value = true
    receiptTimer = window.setTimeout(() => {
      receiptVisible.value = false
    }, 12000)
  },
  { immediate: true },
)

const copy = computed(() => copyOf(st.currentEvent, st.homeCategory))
const canReturn = computed(() => categoryForEvent(st.currentEvent, st.homeCategory) === 'red')
const canUseGuestProfiles = computed(() => isHumanLedgerEvent(st.currentEvent))
const queueCount = computed(() => queueFor(st.currentEvent?.id).length)
const items = computed(() => pageItems())
const pages = computed(() => totalPages())
const stats = computed(() => computeStats(st.gifts))
// 结簿归档与手动锁定共用一套禁用逻辑，但只读横幅单独提示、不遮住礼簿。
const readOnly = computed(() => st.locked || isArchived())
const isPreparingKey = computed(() => st.ledgerLoadStage.includes('加密密钥'))
const reviewCount = computed(() => {
  reviewTick.value
  return filterReviewed(buildReviewQueue(st.gifts), st.currentEvent?.id).length
})

// 汇总金额变化时做一次 count-up；但首次拿到账簿数据要直接显示，
// 否则进入账簿会先播 420ms 数字滚动，看起来像还在加载。
const reduceMotion = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
const displayTotal = ref(0)
let totalRaf = 0
let totalHasData = false
watch(
  () => stats.value.totalAmount,
  (next, prev) => {
    const to = Number(next) || 0
    if (!totalHasData || prev === undefined || reduceMotion) {
      displayTotal.value = to
      totalHasData = st.gifts.length > 0
      return
    }
    const from = Number(displayTotal.value) || 0
    if (from === to) {
      displayTotal.value = to
      return
    }
    cancelAnimationFrame(totalRaf)
    const start = performance.now()
    const duration = 420
    // 按缓动曲线刷新汇总数字动画。
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      displayTotal.value = from + (to - from) * eased
      if (t < 1) totalRaf = requestAnimationFrame(tick)
      else displayTotal.value = to
    }
    totalRaf = requestAnimationFrame(tick)
  },
  { immediate: true },
)
onBeforeUnmount(() => cancelAnimationFrame(totalRaf))
const subtotal = computed(() => items.value.reduce((sum, gift) => sum + (Number(gift.data?.amount) || 0), 0))
const amountText = computed(() => amountPreview(entry.amount))
const hasAmount = computed(() => Number(entry.amount) > 0)
const book = computed(() => bookMarkup(items.value))
const eventSub = computed(() => {
  const ev = st.currentEvent || {}
  const date = formatDate(ev.startDateTime)
  return [ev.template, date, ev.location].filter(Boolean).join(' · ')
})

let pageTimer = 0
// 按方向切换当前页，并在有效页码范围内保持状态。
function pageBy(direction) {
  const next = st.currentPage + direction
  if (next >= 1 && next <= pages.value) {
    st.currentPage = next
    const el = document.getElementById('gift-book-content')
    if (el) {
      const cls = direction > 0 ? 'gb-page-turn-next' : 'gb-page-turn-prev'
      // 连翻时先清掉上一次的收尾定时器，否则旧定时器会把新动画提前掐断（闪跳）。
      clearTimeout(pageTimer)
      el.classList.remove('gb-page-turn-next', 'gb-page-turn-prev')
      void el.offsetWidth
      el.classList.add(cls)
      pageTimer = window.setTimeout(() => el.classList.remove(cls), 320)
    }
    afterPaint(() => playPage(direction))
  }
}

// 总额/人数变化时给汇总卡一次轻量强调，不做常驻动画。
watch(
  () => [stats.value.totalAmount, stats.value.totalGivers, subtotal.value],
  () => pulse(document.querySelector('.ledger-summary')),
)

// 拦截表单默认提交，校验后执行正式保存流程。
function onSubmit() {
  submitGift({ ...entry }, resetEntry)
}

// 「跳过」占住纸簿里的一行，之后点那一格可以原位补录，后面的序号不会前移。
// 跳过当前录入并保留一行空白占位。
function onBlank() {
  submitBlank(resetEntry)
}

// 把普通手机浏览器中的录入区或礼簿区平滑滚动到视口顶部。
function scrollToSection(which) {
  const target = document.getElementById(which === 'entry' ? 'entry-panel' : 'book-panel')
  target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
}

// 「在礼簿中查看」：翻到那一页并把它滚到视野中间，闪一下做定位。
// 关闭录入回执并定位到最近保存的礼金行。
async function revealRecent() {
  receiptVisible.value = false
  if (pwaAppMode) {
    mobileTab.value = 'ledger'
    await nextTick()
  }
  if (recentEntry.index < 0) {
    document.querySelector('.gift-book-frame')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' })
    return
  }
  await focusGiftRow(recentEntry.index)
}

// 使用当前姓名、金额和高级筛选条件执行礼金查找。
const onSearch = () => runSearch(searchName.value, searchAmount.value, { unreturned: searchUnreturned.value, relation: searchRelation.value, type: searchType.value })
// 返回家庭首页并清理当前账簿视图。
const goHome = () => showHome()
// 锁定或解锁当前账簿页面。
const onToggleLock = () => toggleLedgerLock()

// 锁定遮罩里的解锁表单
const unlockPassword = ref('')
const unlockError = ref('')
const unlocking = ref(false)
const currentEvent = computed(() => st.currentEvent)

// 校验账簿密码并解除当前页面的锁定遮罩。
async function onUnlockSubmit() {
  if (unlocking.value) return
  unlocking.value = true
  unlockError.value = ''
  try {
    const result = await verifyLedgerPassword(st.currentEvent.id, unlockPassword.value)
    if (result.ok) {
      st.locked = false
      writeLocked(st.currentEvent.id, false)
      unlockPassword.value = ''
    } else {
      unlockError.value = result.message || '管理密码不正确'
    }
  } catch (err) {
    unlockError.value = err.message || '无法连接服务器，请稍后重试'
  } finally {
    unlocking.value = false
  }
}

// 切换大字号显示偏好。
const onToggleLargeText = () => toggleLargeText()
// 手动重试同步当前账簿汇总。
const onRetrySync = async () => {
  await syncEventTotal()
}
// 打开当前账簿的二维码浮层。
const showQr = () => showQrDialog()
// 打开操作人选择器并记录本次录入的操作人。
const chooseOperator = () => openOperatorPicker(st.family?.id, (name) => {
  operatorName.value = name
})

// 执行账簿菜单中的切换、设置或删除操作。
function menu(action) {
  dropdownOpen.value = false
  if (action === 'switch') return showHome()
  if (action === 'edit') return openSettings()
  if (action === 'delete') return openSettings({ section: 'delete' })
}

// 展开账簿菜单并把焦点移到指定菜单项。
async function openEventMenu(position = 'first') {
  dropdownOpen.value = true
  await nextTick()
  const items = [...(eventMenu.value?.querySelectorAll('[role="menuitem"]') || [])]
  if (!items.length) return
  items[position === 'last' ? items.length - 1 : 0].focus()
}

// 关闭账簿菜单，并可选择把焦点返回触发按钮。
function closeEventMenu(restoreFocus = false) {
  dropdownOpen.value = false
  if (restoreFocus) eventSwitchButton.value?.focus({ preventScroll: true })
}

// 展开或关闭账簿操作菜单。
function toggleEventMenu() {
  if (dropdownOpen.value) closeEventMenu()
  else void openEventMenu('first')
}

// 为账簿菜单实现方向键、Home/End、Escape 和 Tab 行为。
function onEventMenuKeydown(event) {
  const items = [...(eventMenu.value?.querySelectorAll('[role="menuitem"]') || [])]
  if (!items.length) return
  const activeIndex = items.indexOf(document.activeElement)
  let nextIndex = activeIndex
  if (event.key === 'ArrowDown') nextIndex = activeIndex < 0 ? 0 : (activeIndex + 1) % items.length
  else if (event.key === 'ArrowUp') nextIndex = activeIndex < 0 ? items.length - 1 : (activeIndex - 1 + items.length) % items.length
  else if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = items.length - 1
  else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeEventMenu(true)
    return
  } else if (event.key === 'Tab') {
    closeEventMenu(true)
    return
  } else {
    return
  }
  event.preventDefault()
  items[nextIndex]?.focus()
}

// 处理礼金行点击，并关闭账簿菜单的外部点击区域。
function onDocClick(event) {
  const cell = event.target.closest?.('[data-gift-index]')
  if (cell && cell.classList.contains('name-cell')) {
    const index = Number(cell.dataset.giftIndex)
    if (Number.isFinite(index)) openGiftDetails(index)
  }
  if (dropdownOpen.value && !event.target.closest?.('.event-switch') && !event.target.closest?.('.event-menu')) {
    closeEventMenu()
  }
}

const pageInput = ref(1)
const pageEditing = ref(false)
const pageJumpInput = ref(null)

// 进入页码原地编辑，并聚焦全选当前页码。
async function startPageEdit() {
  pageInput.value = st.currentPage
  pageEditing.value = true
  await nextTick()
  pageJumpInput.value?.focus()
  pageJumpInput.value?.select()
}

// 结束页码输入并恢复普通分页控件。
function finishPageEdit() {
  pageEditing.value = false
}

// 取消页码编辑且不跳转页面。
function cancelPageEdit() {
  pageEditing.value = false
}
watch(
  () => st.currentPage,
  (value) => { pageInput.value = value },
  { immediate: true },
)
watch(pages, (value) => {
  if (pageInput.value > value) pageInput.value = value
})

const pageRange = computed(() => pageRangeFor(st.currentPage, st.gifts.length))

// 把用户输入限制在有效页码后跳转。
function jumpPage(target) {
  pageEditing.value = false
  const value = Math.min(Math.max(1, Number(target) || 1), pages.value)
  if (value !== st.currentPage) {
    const direction = value > st.currentPage ? 1 : -1
    st.currentPage = value
    afterPaint(() => playPage(direction))
  }
  pageInput.value = value
}

// 提交页码输入框中的值并退出编辑状态。
function jumpToInput() {
  jumpPage(pageInput.value)
  pageEditing.value = false
}

// 处理键盘事件，并保持文本输入与无障碍操作可用。
function onKeydown(event) {
  if (event.key === 'Escape' && mobileMoreOpen.value) {
    event.preventDefault()
    closeMobileTools(true)
    return
  }
  if (event.key === 'Escape' && dropdownOpen.value) {
    closeEventMenu(eventMenu.value?.contains(document.activeElement))
    return
  }
  // Alt+N 回到姓名框：手机外接键盘和桌面录入都常用。
  if (event.altKey && (event.key === 'n' || event.key === 'N')) {
    event.preventDefault()
    document.getElementById('guest-name')?.focus()
    return
  }
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === '/') {
    event.preventDefault()
    if (pwaAppMode) mobileTab.value = 'query'
    void nextTick(() => searchNameInput.value?.focus())
    return
  }
  if (event.key === 'Home') {
    event.preventDefault()
    jumpPage(1)
    return
  }
  if (event.key === 'End') {
    event.preventDefault()
    jumpPage(pages.value)
    return
  }
  if (event.key === 'ArrowLeft') pageBy(-1)
  if (event.key === 'ArrowRight') pageBy(1)
}

// 其他设备写入后：防抖重拉当前账簿，保留页码，不打断正在输入的表单。
let remoteTimer = 0
let remoteWasAtEnd = false
let remotePage = 1
// 远端变更一律立即拉取：不再用 setTimeout 防抖，避免后台标签被节流后不刷新。
// 并发时只保留一次补拉，避免同一批变更把请求打满。
let giftRefreshing = false
let giftRefreshPending = false
let screenUnmounted = false

// 从服务端刷新当前账簿密文，并在并发刷新时合并为一次后续请求。
async function refreshGiftsFromRemote() {
  if (st.locked) return
  if (giftRefreshing) {
    giftRefreshPending = true
    return
  }
  giftRefreshing = true
  const wasAtEnd = remoteWasAtEnd
  const page = remotePage
  const eventId = st.currentEvent?.id
  try {
    await loadGiftsForCurrentEvent()
    if (!screenUnmounted && st.currentEvent?.id === eventId && st.gifts.length) {
      st.currentPage = wasAtEnd ? totalPages() : Math.min(page, totalPages())
    }
  } catch {
    /* 网络暂时不可用：恢复后由重连/网络状态回调补拉 */
  } finally {
    giftRefreshing = false
    if (giftRefreshPending) {
      giftRefreshPending = false
      remoteWasAtEnd = st.currentPage >= totalPages()
      remotePage = st.currentPage
      void refreshGiftsFromRemote()
    }
  }
}

let eventSyncing = false
// 同步当前账簿的音效、声音和分类设置。
async function syncEventSettings(eventId) {
  if (eventSyncing) return
  eventSyncing = true
  try {
    const result = await api.getEvent(eventId)
    if (!screenUnmounted && result?.data && st.currentEvent?.id === eventId) {
      st.currentEvent = { ...st.currentEvent, ...result.data }
      updateSessionEvent(st.currentEvent)
      st.currentPage = Math.min(st.currentPage, totalPages())
    }
  } catch {
    /* 拉不到就保持当前显示，下一次变更或刷新会再同步 */
  } finally {
    eventSyncing = false
  }
}

// 响应其他客户端的实时变更；恢复类事件会强制重新加载。
function onRemoteChange(payload) {
  if (payload.type === 'restore' || payload.type === 'family-restore') {
    clearTimeout(remoteTimer)
    remoteTimer = window.setTimeout(async () => {
      setSyncStatus('数据已恢复，正在刷新…', false)
      try {
        // 整站恢复会影响所有家庭：清掉全部家庭的礼金缓存，避免离线时读到恢复前的数据。
        clearAllLedgerCaches()
        await loadEvents()
        await loadGiftsForCurrentEvent()
      } finally {
        setSyncStatus('')
      }
    }, 400)
    return
  }
  if (!payload.eventId || payload.eventId !== st.currentEvent?.id) return
  // 别的设备改了账簿设置（每页行数、正期、名称…）：拉一次最新账簿，
  // 本机立刻按新行数重排，不用等刷新页面。
  if (payload.type === 'event') {
    // 不用定时器：后台标签会被浏览器节流，导致设置变更迟迟不生效。
    void syncEventSettings(payload.eventId)
    return
  }
  // 在「收到变更的当下」记下是否停在末页：后台标签被节流时，
  // 回调可能晚很多才执行，那时页码可能已经被别的回调改过。
  remoteWasAtEnd = st.currentPage >= totalPages()
  remotePage = st.currentPage
  void refreshGiftsFromRemote()
}

let resyncRequest = null
let stopNetworkWatch = null

// 对当前账簿发起去重的后台重新同步。
function resyncCurrent() {
  if (resyncRequest || screenUnmounted || !st.currentEvent) return resyncRequest
  const eventId = st.currentEvent.id
  const page = st.currentPage
  const wasAtEnd = page >= totalPages()
  const request = (async () => {
    try {
      const [event, loaded] = await Promise.all([
        api.getEvent(eventId).catch(() => null),
        loadGiftsForCurrentEvent().then(() => true).catch(() => false),
      ])
      if (screenUnmounted || st.route !== 'main' || st.currentEvent?.id !== eventId) return
      if (event?.data) {
        st.currentEvent = { ...st.currentEvent, ...event.data }
        updateSessionEvent(st.currentEvent)
      }
      // loadGifts 会把页码拉到末页；这里按回到前台前的浏览位置恢复，
      // 只有原本就在末页的人才跟着最新一页走。
      if (loaded) st.currentPage = wasAtEnd ? totalPages() : Math.min(page, totalPages())
    } catch {
      /* 网络还没恢复时保持现状，下一次可见或 SSE 重连会再补 */
    }
  })()
  resyncRequest = request
  request.finally(() => {
    if (resyncRequest === request) resyncRequest = null
  })
  return request
}

// 页面重新可见时关闭旧菜单并刷新可能过期的数据。
function handleVisible() {
  if (document.visibilityState === 'visible') {
    // 关闭菜单先于网络请求：切回前台时不给用户留下一个卡住的旧菜单。
    dropdownOpen.value = false
    void resyncCurrent()
  }
}

// 触发待复核队列重新计算。
function onReviewChanged() {
  reviewTick.value += 1
}

onMounted(() => {
  screenUnmounted = false
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKeydown)
  // 手机浏览器会冻结后台页面、断掉 SSE：切回前台时主动补一次同步，
  // 不用用户手动刷新才能看到别的设备新记的礼金或改过的每页行数。
  document.addEventListener('visibilitychange', handleVisible)
  window.addEventListener('gb-review-change', onReviewChanged)
  // 网络从断开恢复、或 SSE 断线重连成功时，立即补一次当前账簿的变更。
  stopNetworkWatch = watch(
    () => net.health.level,
    (level, previous) => {
      if (level === 'good' && previous && previous !== 'good') void resyncCurrent()
    },
  )
  startRealtime(onRemoteChange, () => void resyncCurrent())
})

onBeforeUnmount(() => {
  screenUnmounted = true
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('visibilitychange', handleVisible)
  window.removeEventListener('gb-review-change', onReviewChanged)
  stopNetworkWatch?.()
  stopNetworkWatch = null
  stopRealtime()
  clearTimeout(remoteTimer)
  remoteTimer = 0
  giftRefreshing = false
  giftRefreshPending = false
  eventSyncing = false
  resyncRequest = null
})
</script>
