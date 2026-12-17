<template>
  <div
    id="app-container"
    :class="{ [`mobile-view-${mobileTab}`]: pwaAppMode, 'mobile-more-open': pwaAppMode && mobileMoreOpen }"
  >
    <div id="main-screen" :class="{ 'main-locked': st.locked }">
      <!-- 安装后的 PWA 使用独立顶部栏；普通浏览器继续走下面的原顶栏。 -->
      <header v-if="pwaAppMode" class="pwa-app-bar">
        <button type="button" class="pwa-app-home" aria-label="返回家庭首页" title="返回家庭首页" @click="goHome">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4.5 10.2 12 4l7.5 6.2v9.1a1.2 1.2 0 0 1-1.2 1.2H5.7a1.2 1.2 0 0 1-1.2-1.2z" />
            <path d="M9.2 20.5v-6.2h5.6v6.2" />
          </svg>
        </button>
        <div class="pwa-app-context">
          <div class="relative">
            <button
              ref="eventSwitchButton"
              type="button"
              class="pwa-app-ledger-switch"
              :aria-expanded="dropdownOpen"
              :aria-label="`切换或管理账簿：${st.currentEvent?.name || '当前账簿'}`"
              aria-haspopup="menu"
              aria-controls="event-menu"
              @click.stop="toggleEventMenu"
              @keydown.down.prevent="openEventMenu('first')"
              @keydown.up.prevent="openEventMenu('last')"
            >
              <span>{{ st.currentEvent?.name }}</span>
              <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" clip-rule="evenodd" /></svg>
            </button>
            <div v-if="dropdownOpen" ref="eventMenu" id="event-menu" class="event-menu pwa-app-menu" role="menu" aria-label="账簿操作" @keydown="onEventMenuKeydown">
              <button type="button" role="menuitem" tabindex="-1" @click.prevent="menu('switch')">切换或新建账簿</button>
              <button v-if="canManageFamily" type="button" role="menuitem" tabindex="-1" @click.prevent="menu('edit')">账簿设置</button>
              <div v-if="canManageFamily" class="event-menu-separator" role="separator"></div>
              <button v-if="canManageFamily" type="button" role="menuitem" tabindex="-1" class="is-danger" @click.prevent="menu('delete')">删除账簿</button>
            </div>
          </div>
          <p>{{ categoryName }} · {{ eventSub }}</p>
        </div>
        <div class="pwa-app-bar-actions">
          <button v-if="queueCount" id="queue-chip" type="button" class="pwa-app-count" aria-label="查看待同步记录" @click="openQueueCenter">
            {{ queueCount }}
          </button>
          <button
            id="mobile-more-btn"
            ref="mobileMoreButton"
            type="button"
            class="pwa-app-more"
            aria-label="更多现场工具"
            title="更多现场工具"
            :aria-expanded="mobileMoreOpen"
            aria-controls="mobile-tools-panel"
            @click="toggleMobileTools"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="5" cy="12" r="1.7" />
              <circle cx="12" cy="12" r="1.7" />
              <circle cx="19" cy="12" r="1.7" />
            </svg>
            <i v-if="reviewCount" aria-hidden="true"></i>
          </button>
        </div>
      </header>

      <header v-else class="main-header">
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
                <button v-if="canManageFamily" type="button" role="menuitem" tabindex="-1" @click.prevent="menu('edit')">账簿设置</button>
                <div v-if="canManageFamily" class="event-menu-separator" role="separator"></div>
                <button v-if="canManageFamily" type="button" role="menuitem" tabindex="-1" class="is-danger" @click.prevent="menu('delete')">删除账簿</button>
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
            :class="{ 'is-mobile-open': mobileMoreOpen, 'is-browser-open': browserToolsOpen }"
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
              <button v-if="canManageFamily" id="settings-tool-btn" class="main-tool" type="button" title="账簿设置：名称、时间、每页行数" @click="openSettings()">设置</button>
              <button v-if="canEditFamily" id="lock-btn" class="main-tool" type="button" title="暂时锁定录入与修改" @click="onToggleLock">{{ st.locked ? '解锁' : '锁定' }}</button>
            </div>
            <button
              type="button"
              class="browser-tools-toggle"
              :aria-expanded="browserToolsOpen"
              @click.stop="browserToolsOpen = !browserToolsOpen"
            >
              <span>{{ browserToolsOpen ? '收起账簿工具' : '更多账簿工具' }}</span>
              <small>扫描 · 大字 · 设置 · 锁定</small>
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path :d="browserToolsOpen ? 'm5 12 5-5 5 5' : 'm5 8 5 5 5-5'" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <!-- App 的次要现场动作收在底部动作面板里，主导航只保留四个稳定目的地。 -->
      <div
        v-if="pwaAppMode"
        id="mobile-tools-panel"
        ref="mobileToolsPanel"
        class="pwa-action-sheet"
        :class="{ 'is-open': mobileMoreOpen }"
        :role="mobileMoreOpen ? 'dialog' : undefined"
        :aria-modal="mobileMoreOpen ? 'true' : undefined"
        :aria-label="mobileMoreOpen ? '更多现场工具' : undefined"
        @click="onMobileToolAction"
        @keydown="onMobileToolsKeydown"
      >
        <div class="pwa-action-sheet-handle" aria-hidden="true"></div>
        <div class="pwa-action-sheet-head">
          <div>
            <strong>现场工具</strong>
            <span>当前账簿 · {{ st.currentEvent?.name }}</span>
          </div>
          <button ref="mobileToolsClose" type="button" class="pwa-action-sheet-close" aria-label="关闭现场工具" @click="closeMobileTools(true)">完成</button>
        </div>
        <div class="pwa-action-sheet-grid">
          <button id="qr-show-btn" type="button" @click="showQr">
            <span class="pwa-tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM15 14h2v2h-2zM19 14h1v3h-3v3h-3v-2" /></svg></span>
            <span class="pwa-tool-label">收款码</span>
          </button>
          <button id="review-btn" type="button" @click="openReviewQueue">
            <span class="pwa-tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3.5 20 6v5.4c0 4.6-3 7.6-8 9.1-5-1.5-8-4.5-8-9.1V6z" /><path d="m8.4 11.8 2.2 2.2 4.9-5" /></svg></span>
            <span class="pwa-tool-label">核对<span v-if="reviewCount" class="pwa-tool-badge">{{ reviewCount > 99 ? '99+' : reviewCount }}</span></span>
          </button>
          <button id="stats-btn" type="button" @click="openStats">
            <span class="pwa-tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 19V9M12 19V5M19 19v-7" /></svg></span>
            <span class="pwa-tool-label">统计</span>
          </button>
          <button id="print-btn" type="button" @click="openPrint">
            <span class="pwa-tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M7 8V4h10v4M7 17H5a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2M7 14h10v6H7z" /></svg></span>
            <span class="pwa-tool-label">打印</span>
          </button>
          <button id="export-btn" type="button" class="is-primary" @click="openExport">
            <span class="pwa-tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M8 11l4 4 4-4M5 19h14" /></svg></span>
            <span class="pwa-tool-label">导出</span>
          </button>
          <button id="ocr-btn" type="button" :disabled="!st.ocrAvailable || readOnly" :title="st.ocrAvailable ? '扫描账簿' : '当前部署未内置 OCR'" @click="openOcr">
            <span class="pwa-tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 8h8v8H8z" /></svg></span>
            <span class="pwa-tool-label">{{ canReturn ? '扫描礼簿' : '扫描' }}</span>
          </button>
          <button v-if="canUseGuestProfiles" id="guest-profile-btn" type="button" @click="openGuestProfiles">
            <span class="pwa-tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3" /><path d="M3.5 19c.8-3 3-4.6 5.5-4.6s4.7 1.6 5.5 4.6M16 8h5M18.5 5.5v5" /></svg></span>
            <span class="pwa-tool-label">来宾档案</span>
          </button>
          <button type="button" class="large-text-toggle" :aria-pressed="st.largeText" @click="onToggleLargeText">
            <span class="pwa-tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h8M8 6v12M15 10h5M17.5 10v8" /></svg></span>
            <span class="pwa-tool-label">{{ st.largeText ? '标准字' : '大字' }}</span>
          </button>
          <button v-if="canManageFamily" id="settings-tool-btn" type="button" @click="openLedgerSettingsFromTools">
            <span class="pwa-tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6" /></svg></span>
            <span class="pwa-tool-label">账簿设置</span>
          </button>
          <button v-if="canEditFamily" id="lock-btn" type="button" @click="onToggleLock">
            <span class="pwa-tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg></span>
            <span class="pwa-tool-label">{{ st.locked ? '解锁账簿' : '锁定账簿' }}</span>
          </button>
        </div>
        <button type="button" class="pwa-action-sheet-cancel" @click="closeMobileTools(true)">取消</button>
      </div>

      <div v-if="st.locked" class="lock-banner">
        <span>账簿已锁定，录入与修改已暂停。</span>
        <button id="unlock-btn" type="button" @click="onToggleLock">解锁</button>
      </div>
      <div v-else-if="isArchived()" class="gb-readonly-banner" role="status">
        <span>这本账簿已结簿归档，只能查看、统计与导出；{{ canReturn ? '红事的回礼登记与撤销仍然可用' : '如需继续登记，请到「设置 → 结簿归档」解除' }}。</span>
      </div>

      <div v-if="st.syncMessage" class="sync-status" :class="{ 'sync-error': st.syncIsError }" role="status">
        <span>{{ st.syncMessage }}</span>
        <button id="retry-sync-btn" type="button" @click="onRetrySync">重试同步</button>
      </div>

      <!-- 设置是独立的管理控制台；账簿身份、现场入口和数据安全分层呈现。 -->
      <section
        v-if="pwaAppMode && mobileTab === 'settings'"
        id="pwa-settings-page"
        class="pwa-settings-page pwa-management-page"
        :class="{ 'is-overview': managementView === 'overview' }"
        aria-labelledby="pwa-settings-title"
      >
        <header class="pwa-management-heading">
          <div>
            <h1 id="pwa-settings-title">{{ managementView === 'overview' ? '设置' : managementTitle }}</h1>
            <p>{{ managementView === 'overview' ? `${st.family?.name || '我的家庭'} · ${familyRoleLabel}` : '账簿设置' }}</p>
          </div>
          <button v-if="managementView === 'overview'" type="button" @click="goHome">家庭首页</button>
          <button v-else type="button" class="pwa-management-back" @click="openManagementView('overview')">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 5-5 5 5 5" /></svg>
            返回
          </button>
        </header>

        <template v-if="managementView === 'overview'">
          <article class="pwa-management-identity pwa-management-summary">
            <div class="pwa-management-id-row">
              <span class="pwa-management-seal" aria-hidden="true">{{ categoryName.slice(0, 1) }}</span>
              <span class="pwa-management-id">No.{{ eventDisplayId }}</span>
              <span class="pwa-management-state" :class="{ 'is-warning': isArchived() }">{{ isArchived() ? '已结簿' : '登记中' }}</span>
            </div>
            <h2>{{ st.currentEvent?.name || '未选择账簿' }}</h2>
            <p>{{ eventSub || '未填写日期与地点' }}</p>
            <div class="pwa-management-figures">
              <span><b>{{ formatCurrency(displayTotal) }}</b><small>累计金额</small></span>
              <span><b>{{ stats.recordCount }}</b><small>登记笔数</small></span>
              <span><b>{{ stats.totalGivers }}</b><small>来宾人数</small></span>
            </div>
          </article>

          <div class="pwa-management-card-grid" aria-label="设置分类">
            <button v-if="canManageFamily" id="pwa-settings-ledger" type="button" @click="openManagementView('ledger')">
              <span class="pwa-management-card-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17z" /><path d="M5 17.2A2.3 2.3 0 0 1 7.3 15H19M9 8h6M9 11h4" /></svg></span>
              <span><strong>账簿资料</strong><small>名称与账期</small></span>
              <b aria-hidden="true">›</b>
            </button>
            <button v-if="canManageFamily" id="pwa-settings-voice" type="button" @click="openManagementView('voice')">
              <span class="pwa-management-card-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 9v6h3l5 4V5L8 9z" /><path d="M16 9.5a4 4 0 0 1 0 5M18.5 7a7 7 0 0 1 0 10" /></svg></span>
              <span><strong>语音与反馈</strong><small>{{ st.currentEvent?.voiceEnabled === false ? '当前已关闭' : '录入后播报' }}</small></span>
              <b aria-hidden="true">›</b>
            </button>
            <button v-if="canManageFamily" id="pwa-settings-guests" type="button" @click="openManagementView('guests')">
              <span class="pwa-management-card-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3" /><path d="M3.5 19c.8-3 3-4.6 5.5-4.6s4.7 1.6 5.5 4.6M17 8v6M14 11h6" /></svg></span>
              <span><strong>宾客入口</strong><small>扫码与来访</small></span>
              <b aria-hidden="true">›</b>
            </button>
            <button id="pwa-settings-data" type="button" @click="openManagementView('data')">
              <span class="pwa-management-card-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h16v13H4zM8 3.5v6M16 3.5v6M8 12h8M8 16h5" /></svg></span>
              <span><strong>现场与数据</strong><small>核对与导出</small></span>
              <b aria-hidden="true">›</b>
            </button>
            <button v-if="canEditFamily" id="pwa-settings-queue" type="button" @click="openManagementView('queue')">
              <span class="pwa-management-card-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5h14v14H5zM8 9h8M8 13h5M8 17h7" /></svg></span>
              <span><strong>待同步中心</strong><small>{{ queueCount ? `${queueCount} 条待写入` : '队列已清空' }}</small></span>
              <b :class="{ 'is-alert': queueCount }" aria-hidden="true">{{ queueCount || '›' }}</b>
            </button>
          </div>
        </template>

        <template v-else-if="managementView === 'ledger'">
          <form class="pwa-management-detail" @submit.prevent="saveManagementLedger">
            <label><span>账簿名称</span><input v-model="managementForm.name" type="text" maxlength="80" required /></label>
            <div class="pwa-management-detail-grid">
              <label><span>正日期</span><input v-model="managementForm.ceremonyDate" type="date" /></label>
              <label><span>正日期时间</span><input v-model="managementForm.ceremonyTime" type="time" /></label>
              <label><span>开始日期</span><input v-model="managementForm.startDate" type="date" /></label>
              <label><span>开始时间</span><input v-model="managementForm.startTime" type="time" /></label>
              <label><span>结束日期</span><input v-model="managementForm.endDate" type="date" /></label>
              <label><span>结束时间</span><input v-model="managementForm.endTime" type="time" /></label>
            </div>
            <label><span>地点</span><input v-model="managementForm.location" type="text" maxlength="120" placeholder="选填，例如酒店或礼堂" /></label>
            <label><span>账簿备注</span><textarea v-model="managementForm.note" rows="3" maxlength="2000" placeholder="选填，只保留必要说明"></textarea></label>
            <fieldset>
              <legend>每页行数</legend>
              <div class="pwa-management-choice">
                <button v-for="size in [8, 10, 12]" :key="size" type="button" :class="{ 'is-active': managementForm.perPage === size }" @click="managementForm.perPage = size">{{ size }} 行</button>
              </div>
            </fieldset>
            <button id="pwa-advanced-settings" type="button" class="pwa-management-more" @click="openSettings({ section: 'pagination' })">
              <span><strong>高级账簿参数</strong><small>页段规则、封面图、语速反馈、转移家庭与单簿备份</small></span>
              <b aria-hidden="true">›</b>
            </button>
            <p v-if="managementError" class="pwa-management-error" role="alert">{{ managementError }}</p>
            <button type="submit" class="pwa-management-save" :disabled="managementSaving">{{ managementSaving ? '保存中…' : '保存账簿资料' }}</button>
            <section class="pwa-management-detail-danger">
              <button type="button" @click="toggleManagementArchive">{{ isArchived() ? '解除结簿' : '结簿归档' }}</button>
              <button type="button" class="is-danger" @click="openSettings({ section: 'delete' })">删除这本账簿</button>
            </section>
          </form>
        </template>

        <template v-else-if="managementView === 'voice'">
          <form class="pwa-management-detail" @submit.prevent="saveManagementVoice">
            <label class="pwa-management-toggle">
              <span><b>录入后语音播报</b><small>朗读姓名和金额，账簿记录不受影响</small></span>
              <input v-model="managementForm.voiceEnabled" type="checkbox" />
            </label>
            <label>
              <span>音色</span>
              <span class="pwa-management-select-row">
                <select id="pwa-management-voice" v-model="managementForm.voiceName" aria-label="播报音色">
                  <option value="">系统默认音色</option>
                  <optgroup v-for="group in managementVoiceGroups" :key="group.label" :label="group.label">
                    <option v-for="option in group.options" :key="option.value" :value="option.value">{{ option.label }}</option>
                  </optgroup>
                </select>
                <button id="pwa-preview-voice" type="button" @click="previewManagementVoice">试听</button>
              </span>
            </label>
            <label><span>最低播报金额</span><input v-model.number="managementForm.minSpeechAmount" type="number" min="0" step="0.01" inputmode="decimal" /></label>
            <div class="pwa-management-range-grid">
              <label>
                <span>语速 <output>{{ Number(managementForm.voiceRate).toFixed(1) }}×</output></span>
                <input v-model.number="managementForm.voiceRate" type="range" min="0.5" max="2" step="0.1" />
              </label>
              <label>
                <span>音量 <output>{{ Math.round(Number(managementForm.voiceVolume) * 100) }}%</output></span>
                <input v-model.number="managementForm.voiceVolume" type="range" min="0" max="1" step="0.1" />
              </label>
            </div>
            <label class="pwa-management-toggle">
              <span><b>点击与落印提示音</b><small>使用设备合成轻音效，不下载外部音频</small></span>
              <input v-model="managementForm.soundEnabled" type="checkbox" />
            </label>
            <label class="pwa-management-toggle">
              <span><b>始终播放完整动效</b><small>忽略系统的减弱动态效果偏好</small></span>
              <input v-model="managementForm.motionFull" type="checkbox" />
            </label>
            <p class="pwa-management-detail-hint">语音规则随账簿保存；音色、语速、音量、提示音和动效只保存在这台设备。</p>
            <p v-if="managementError" class="pwa-management-error" role="alert">{{ managementError }}</p>
            <button type="submit" class="pwa-management-save" :disabled="managementSaving">{{ managementSaving ? '保存中…' : '保存语音与反馈' }}</button>
          </form>
        </template>

        <template v-else-if="managementView === 'guests'">
          <div class="pwa-management-detail pwa-management-action-page">
            <button id="pwa-guest-entry" type="button" @click="openGuestEntry"><span><strong>宾客扫码登记</strong><small>来宾填写，主家核对入账</small></span><b aria-hidden="true">›</b></button>
            <button id="pwa-visit-entry" type="button" @click="openVisitEntry"><span><strong>来访登记</strong><small>生成签到表单与二维码</small></span><b aria-hidden="true">›</b></button>
            <button v-if="isSiteAdmin" id="pwa-public-url" type="button" @click="openPublicURL"><span><strong>公开访问域名</strong><small>宾客码与来访码使用自己的域名</small></span><b aria-hidden="true">›</b></button>
            <div class="pwa-management-callout"><b>免费中转</b><p>继续使用当前反代或绿联外链地址；入口生成后会直接带出当前公开地址。</p></div>
          </div>
        </template>

        <template v-else-if="managementView === 'data'">
          <div class="pwa-management-detail pwa-management-action-page">
            <button type="button" @click="showQr"><span><strong>收款码</strong><small>现场展示或更换收款二维码</small></span><b aria-hidden="true">›</b></button>
            <button type="button" @click="openReviewQueue"><span><strong>异常核对</strong><small>检查可能重复或需要确认的记录</small></span><b :class="{ 'is-alert': reviewCount }">{{ reviewCount ? `${reviewCount} 项` : '已核对' }}</b></button>
            <button v-if="canEditFamily" type="button" @click="openManagementView('handover')"><span><strong>现场交账复核</strong><small>按渠道实点、核对差额并保存加密快照</small></span><b aria-hidden="true">›</b></button>
            <button type="button" @click="openExport"><span><strong>导出账簿</strong><small>Excel、PDF 与 Word</small></span><b aria-hidden="true">›</b></button>
            <button type="button" @click="openPrint"><span><strong>打印设置</strong><small>A4 版式与打印预览</small></span><b aria-hidden="true">›</b></button>
            <button type="button" @click="openStats"><span><strong>完整统计</strong><small>金额、关系、收款方式与回礼</small></span><b>{{ stats.recordCount }} 笔</b></button>
            <button type="button" @click="openCrossLedgerSearch"><span><strong>家庭内跨账簿查询</strong><small>只查本会话已解锁账簿，明文不出浏览器</small></span><b aria-hidden="true">›</b></button>
            <button v-if="canUseGuestProfiles" type="button" @click="openGuestProfiles"><span><strong>来宾档案</strong><small>查看往来记录</small></span><b aria-hidden="true">›</b></button>
          </div>
        </template>

        <template v-else-if="managementView === 'queue'">
          <OfflineQueuePanel />
        </template>

        <template v-else-if="managementView === 'handover'">
          <HandoverPanel />
        </template>
      </section>

      <main v-if="pwaAppMode" class="pwa-app-content">
        <section v-show="mobileTab === 'entry'" id="pwa-entry-page" class="pwa-screen pwa-entry-screen" aria-labelledby="pwa-entry-title">
          <header class="pwa-screen-title">
            <div>
              <h1 id="pwa-entry-title">记一笔</h1>
            </div>
            <button type="button" class="pwa-operator-button" @click="chooseOperator">
              <span aria-hidden="true">{{ operatorName.slice(0, 1) }}</span>
              <small>{{ operatorName }}</small>
            </button>
          </header>
          <p v-if="st.family?.canEdit === false" class="pwa-readonly-note" role="status">
            当前设备是只读成员，可以查询、统计和导出，不能新增或修改礼金。
          </p>

          <div class="pwa-entry-workspace">
          <article class="last-entry-card pwa-last-entry" :class="{ 'is-empty': !recentEntry.name }" aria-live="polite">
            <header>
              <span class="pwa-last-entry-label">{{ recentEntry.name ? '最近一笔' : '等待第一笔' }}</span>
              <span class="pwa-last-entry-total">
                本簿 {{ st.giftsLoaded ? formatCurrency(displayTotal) : '读取中…' }}
                <small v-if="st.giftsLoaded">{{ stats.recordCount }} 笔 · {{ stats.totalGivers }} 位</small>
              </span>
            </header>
            <template v-if="recentEntry.name">
              <div class="last-entry-main">
                <div>
                  <strong>{{ recentEntry.name }}</strong>
                  <p>{{ [recentEntry.phone || '未填写联系方式', recentEntry.type, recentEntry.relation || '未分类'].filter(Boolean).join(' · ') }}</p>
                </div>
                <b>{{ formatCurrency(recentEntry.amount) }}</b>
              </div>
              <p class="last-entry-note">
                <time v-if="recentEntry.at">{{ formatRecentAt(recentEntry.at) }}</time>
                <span>{{ recentEntry.remarks || '未填写备注' }}</span>
              </p>
            </template>
            <template v-else>
              <p class="last-entry-placeholder">录入成功后，这里会保留姓名、电话、备注和金额，方便现场快速复核。</p>
            </template>
          </article>

          <form id="pwa-add-gift-form" class="pwa-entry-form" @submit.prevent="onSubmit" @keydown.alt.s.prevent="onBlank" autocomplete="off">
            <div class="pwa-form-section">
              <label for="pwa-guest-name">来宾姓名</label>
              <div class="pwa-name-field">
                <span aria-hidden="true">{{ entry.name.trim().slice(0, 1) || '客' }}</span>
                <input
                  v-model="entry.name"
                  type="text"
                  id="pwa-guest-name"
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
                <small>{{ entry.name.length }}/20</small>
              </div>
            </div>

            <div class="pwa-form-section pwa-amount-section">
              <label for="pwa-gift-amount">{{ copy.amountLabel }}</label>
              <div class="pwa-amount-field">
                <span>¥</span>
                <input
                  v-model="entry.amount"
                  type="number"
                  id="pwa-gift-amount"
                  placeholder="0.00"
                  required
                  min="0"
                  max="1000000"
                  step="0.01"
                  inputmode="decimal"
                  enterkeyhint="done"
                  :disabled="readOnly"
                />
                <small>元</small>
              </div>
              <p class="pwa-amount-preview">{{ hasAmount ? amountText : '输入金额后显示中文大写' }}</p>
              <div class="pwa-quick-amounts" aria-label="常用金额">
                <button v-for="quick in [100, 200, 500, 1000]" :key="quick" type="button" :disabled="readOnly" @click="entry.amount = String(quick)">{{ quick }}</button>
              </div>
            </div>

            <div class="pwa-form-section">
              <label>收款方式</label>
              <div class="pwa-segmented" role="radiogroup" aria-label="收款方式">
                <label v-for="option in PAYMENT_OPTIONS" :key="option">
                  <input v-model="entry.type" type="radio" name="pwa-payment-type" :value="option" :disabled="readOnly" />
                  <span>{{ option }}</span>
                </label>
              </div>
            </div>

            <div class="pwa-form-section pwa-optional-fields">
              <div class="pwa-entry-meta-actions">
                <button type="button" class="pwa-disclosure-row" :aria-expanded="entryMore || Boolean(entryShow.relation) || Boolean(entryShow.remarks)" @click="toggleEntryMore">
                  <span>
                    <strong>更多信息</strong>
                    <small>电话、关系与备注</small>
                  </span>
                  <b aria-hidden="true">{{ entryMore ? '收起' : '展开' }}</b>
                </button>
                <button type="button" class="pwa-text-action" @click="openFieldPicker">字段偏好</button>
              </div>
              <div v-fold="entryMore || entryShow.relation || entryShow.remarks" class="pwa-more-fields">
                <label v-fold="entryMore || entryShow.relation">
                  <span>关系</span>
                  <select v-model="entry.relation" :disabled="readOnly">
                    <option value="">未分类</option>
                    <option v-for="option in RELATION_OPTIONS" :key="option" :value="option">{{ option }}</option>
                  </select>
                </label>
                <label v-fold="entryMore">
                  <span>电话 / 联系方式</span>
                  <input v-model="entry.phone" type="tel" maxlength="40" inputmode="tel" autocomplete="off" placeholder="选填，方便之后联系" :disabled="readOnly" />
                </label>
                <label v-fold="entryMore || entryShow.remarks">
                  <span>备注</span>
                  <textarea v-model="entry.remarks" rows="2" maxlength="4000" :placeholder="copy.remarksPlaceholder" :disabled="readOnly"></textarea>
                </label>
              </div>
            </div>

            <div class="pwa-entry-dock">
              <button type="submit" id="pwa-submit-gift-btn" :disabled="readOnly">确认录入</button>
              <button type="button" class="pwa-skip-entry" :disabled="readOnly" @click="onBlank">跳过这一行</button>
            </div>
          </form>
          </div>
        </section>

        <section v-show="mobileTab === 'query'" id="pwa-query-page" class="pwa-screen pwa-query-screen" aria-labelledby="pwa-query-title">
          <header class="pwa-screen-title">
            <div>
              <h1 id="pwa-query-title">查记录</h1>
            </div>
            <div class="pwa-query-actions">
              <button type="button" class="pwa-cross-search" @click="openCrossLedgerSearch">全家庭</button>
              <button v-if="canEditFamily" type="button" class="pwa-batch-note" @click="batchNote">批量备注</button>
            </div>
          </header>

          <div class="pwa-query-workspace">
          <form class="pwa-search-form" @submit.prevent="submitPwaSearch">
            <div class="pwa-search-field">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="10.7" cy="10.7" r="6.2" /><path d="m15.4 15.4 4.1 4.1" /></svg>
              <input
                ref="searchNameInput"
                v-model="pwaSearchTerm"
                type="search"
                id="pwa-search-name"
                aria-label="按姓名或电话查找"
                placeholder="搜索姓名或电话"
                autocomplete="off"
                autocapitalize="off"
                autocorrect="off"
                spellcheck="false"
                enterkeyhint="search"
              />
            </div>
            <div class="pwa-search-amount">
              <input v-model="pwaSearchAmount" type="text" inputmode="decimal" aria-label="按金额或金额区间查找" placeholder="金额或 100-500" />
            </div>
            <button type="button" class="pwa-filter-button" :class="{ 'is-active': pwaFilterOpen || searchRelation || searchType || searchUnreturned }" :aria-expanded="pwaFilterOpen" @click="pwaFilterOpen = !pwaFilterOpen">筛选</button>
          </form>

          <div v-fold="pwaFilterOpen" class="pwa-filter-sheet">
            <label>
              <span>关系</span>
              <select v-model="searchRelation">
                <option value="">全部关系</option>
                <option v-for="rel in RELATION_OPTIONS" :key="rel" :value="rel">{{ rel }}</option>
              </select>
            </label>
            <label>
              <span>收款方式</span>
              <select v-model="searchType">
                <option value="">全部方式</option>
                <option v-for="type in PAYMENT_OPTIONS" :key="type" :value="type">{{ type }}</option>
              </select>
            </label>
            <label v-if="canReturn" class="pwa-filter-check">
              <input v-model="searchUnreturned" type="checkbox" />
              <span>只看未回礼</span>
            </label>
          </div>

          <p v-if="pwaAmountInvalid" class="pwa-search-error" role="alert">金额格式不对，请输入 300 或 100-500。</p>
          <div v-if="st.gifts.length" class="pwa-result-heading">
            <strong>{{ pwaQueryMatches.length }} 条记录</strong>
            <span v-if="pwaHasFilters">已按条件筛选</span>
            <span v-else>最近记录</span>
          </div>
          <div v-if="pwaQueryResults.length" class="pwa-record-list">
            <button v-for="record in pwaQueryResults" :key="record.id || record.originalIndex" type="button" class="pwa-record-row" @click="openPwaGift(record.originalIndex)">
              <span class="pwa-record-avatar" aria-hidden="true">{{ String(record.data.name || '?').slice(0, 1) }}</span>
              <span class="pwa-record-copy">
                <span class="pwa-record-main"><strong>{{ record.data.name }}</strong><b>{{ formatCurrency(record.data.amount) }}</b></span>
                <span class="pwa-record-meta">{{ pwaRecordMeta(record) }}</span>
              </span>
              <span class="pwa-row-chevron" aria-hidden="true"></span>
            </button>
          </div>
          <!-- 账簿为空、筛不出结果、金额写错是三件事，分别给不同的下一步。 -->
          <div v-else class="pwa-empty-state">
            <strong>{{ pwaAmountInvalid ? '金额格式需要调整' : pwaHasFilters ? '没有符合这些条件的记录' : '还没有礼金记录' }}</strong>
            <span v-if="pwaAmountInvalid">写成 300 或 100-500 这样的金额或区间就能查。</span>
            <span v-else-if="pwaHasFilters">换个姓氏，或放宽关系、收款方式再试一次。</span>
            <span v-else>录入第一位来宾，这里就会显示记录。</span>
            <button v-if="pwaHasFilters" type="button" @click="clearPwaFilters">清空筛选</button>
            <button v-else type="button" @click="setMobileTab('entry')">去记一笔</button>
          </div>
          <button
            v-if="pwaQueryMatches.length > pwaQueryResults.length"
            type="button"
            class="pwa-load-more"
            @click="pwaQueryLimit += PWA_QUERY_PAGE_SIZE"
          >
            加载更多（还有 {{ pwaQueryMatches.length - pwaQueryResults.length }} 条）
          </button>
          </div>
        </section>

        <section v-show="mobileTab === 'ledger'" id="pwa-ledger-page" class="pwa-screen pwa-ledger-screen" aria-labelledby="pwa-ledger-title">
          <header class="pwa-screen-title">
            <div>
              <h1 id="pwa-ledger-title">账页</h1>
            </div>
            <button type="button" class="pwa-page-menu" @click="openMobileTools">现场工具</button>
          </header>

          <div class="pwa-ledger-workspace">
          <div class="pwa-ledger-summary">
            <span>全簿合计</span>
            <strong>{{ st.giftsLoaded ? formatCurrency(displayTotal) : '读取中…' }}</strong>
            <small>{{ stats.recordCount }} 笔 · {{ stats.totalGivers }} 位来宾</small>
          </div>

          <div v-if="st.gifts.length" class="pwa-page-toolbar">
            <button type="button" aria-label="上一页" :disabled="st.currentPage <= 1" @click="pageBy(-1)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 5-7 7 7 7" /></svg>
            </button>
            <button type="button" class="pwa-page-number" @click="startPageEdit">
              第 {{ st.currentPage }} / {{ pages }} 页
              <small v-if="pageRange">{{ pageRange.from }}–{{ pageRange.to }} 条</small>
            </button>
            <input
              v-if="pageEditing"
              ref="pageJumpInput"
              v-model.number="pageInput"
              class="pwa-page-jump"
              type="number"
              min="1"
              :max="pages"
              inputmode="numeric"
              aria-label="跳转到页码"
              @keydown.enter.prevent="jumpToInput"
              @keydown.esc.prevent="cancelPageEdit"
              @blur="finishPageEdit"
            />
            <button type="button" aria-label="下一页" :disabled="st.currentPage >= pages" @click="pageBy(1)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 5 7 7-7 7" /></svg>
            </button>
          </div>
          <p v-if="st.gifts.length" class="pwa-page-status" aria-live="polite">
            {{ st.giftsLoaded ? `正在显示第 ${st.currentPage} 页` : '正在读取账页' }}
          </p>

          <div v-if="pwaPageRows.length" class="pwa-ledger-list">
            <button
              v-for="row in pwaPageRows"
              :key="row.gift.id || row.index"
              type="button"
              class="pwa-ledger-row"
              :class="{ 'is-blank': row.isBlank, 'is-recent': recentEntry.index === row.index }"
              @click="row.isBlank ? fillBlank(row.index) : openGiftDetails(row.index)"
            >
              <span class="pwa-ledger-index">{{ row.gift.data?.kind === 'blank' ? '—' : row.index + 1 }}</span>
              <span class="pwa-ledger-copy">
                <span class="pwa-ledger-main">
                  <strong>{{ row.isBlank ? '空白占位' : row.gift.data.name }}</strong>
                  <b>{{ row.isBlank ? '补录' : formatCurrency(row.gift.data.amount) }}</b>
                </span>
                <span class="pwa-ledger-meta">{{ row.isBlank ? '点此补录来宾与金额' : pwaRecordMeta(row.gift) }}</span>
                <span v-if="pwaRecordFlags(row.gift).length" class="pwa-ledger-flags">
                  <i v-for="flag in pwaRecordFlags(row.gift)" :key="flag">{{ flag }}</i>
                </span>
              </span>
              <span class="pwa-row-chevron" aria-hidden="true"></span>
            </button>
          </div>
          <div v-else class="pwa-empty-state">
            <strong>还没有礼金记录</strong>
            <span>第一位来宾从这里开始，录入后按页翻看。</span>
            <button type="button" @click="setMobileTab('entry')">去记一笔</button>
          </div>
          </div>
        </section>

        <section v-show="mobileTab === 'stats'" id="pwa-stats-page" class="pwa-screen pwa-stats-screen" aria-labelledby="pwa-stats-title">
          <header class="pwa-screen-title pwa-stats-heading">
            <div>
              <h1 id="pwa-stats-title">统计</h1>
            </div>
            <button type="button" class="pwa-page-menu" @click="openStats">完整报表</button>
          </header>

          <div class="pwa-stats-folio">
          <article class="pwa-stats-hero">
            <span>礼金总额</span>
            <strong>{{ st.giftsLoaded ? formatCurrency(stats.totalAmount) : '读取中…' }}</strong>
            <div>
              <span><b>{{ stats.recordCount }}</b> 笔登记</span>
              <span><b>{{ stats.totalGivers }}</b> 位来宾</span>
              <span><b>{{ formatCurrency(stats.average) }}</b> 人均</span>
            </div>
          </article>

          <div class="pwa-stats-kpis">
            <article>
              <span>已回礼</span>
              <strong>{{ formatCurrency(stats.totalReturned) }}</strong>
              <small>{{ stats.returnedCount }} 笔</small>
            </article>
            <article>
              <span>未回礼</span>
              <strong>{{ Math.max(0, stats.recordCount - stats.returnedCount) }}</strong>
              <small v-if="canReturn">待后续核对</small>
              <small v-else>无需回礼</small>
            </article>
          </div>

          <section class="pwa-stats-panel" aria-labelledby="pwa-stats-payment">
            <header><div><h2 id="pwa-stats-payment">收款方式</h2><p>按实际收款渠道汇总</p></div><span>{{ PAYMENT_OPTIONS.length }} 类</span></header>
            <div class="pwa-stats-bars">
              <div v-for="row in statsPaymentRows" :key="row.label" class="pwa-stats-bar-row">
                <div><span>{{ row.label }}</span><b>{{ formatCurrency(row.amount) }}</b></div>
                <div class="pwa-stats-track" role="progressbar" :aria-label="row.label" :aria-valuenow="Math.round(row.ratio * 100)" aria-valuemin="0" aria-valuemax="100">
                  <i :style="{ width: `${Math.max(row.amount ? 3 : 0, row.ratio * 100)}%` }"></i>
                </div>
              </div>
            </div>
          </section>

          <section class="pwa-stats-panel" aria-labelledby="pwa-stats-relations">
            <header><div><h2 id="pwa-stats-relations">关系汇总</h2><p>用于后续回礼与往来核对</p></div></header>
            <div v-if="statsRelationRows.length" class="pwa-stats-bars">
              <div v-for="row in statsRelationRows" :key="row.label" class="pwa-stats-bar-row">
                <div><span>{{ row.label }}</span><b>{{ formatCurrency(row.amount) }}</b></div>
                <div class="pwa-stats-track" role="progressbar" :aria-label="row.label" :aria-valuenow="Math.round(row.ratio * 100)" aria-valuemin="0" aria-valuemax="100">
                  <i :style="{ width: `${Math.max(row.amount ? 3 : 0, row.ratio * 100)}%` }"></i>
                </div>
              </div>
            </div>
            <p v-else class="pwa-stats-empty">尚未填写关系分类。</p>
          </section>

          <section class="pwa-stats-panel" aria-labelledby="pwa-stats-top">
            <header><div><h2 id="pwa-stats-top">礼金靠前</h2><p>按登记金额排序</p></div></header>
            <ol v-if="stats.topGivers.length" class="pwa-stats-top-list">
              <li v-for="([name, amount], index) in stats.topGivers" :key="`${name}-${index}`">
                <span>{{ index + 1 }}</span><strong>{{ name }}</strong><b>{{ formatCurrency(amount) }}</b>
              </li>
            </ol>
            <p v-else class="pwa-stats-empty">还没有可以汇总的记录。</p>
          </section>

          <article class="pwa-stats-ledger-summary">
            <header><span>账簿汇总</span><b>No.{{ eventDisplayId }}</b></header>
            <h2>{{ st.currentEvent?.name || '当前账簿' }}</h2>
            <p>{{ eventSub || '未填写日期与地点' }}</p>
            <p class="pwa-stats-note">{{ st.currentEvent?.note || '这本账簿还没有备注。' }}</p>
          </article>
          </div>
        </section>
      </main>

      <div v-if="!pwaAppMode" class="ledger-layout">
        <section id="entry-panel" class="entry-panel" :aria-label="copy.entryTitle">
          <article class="last-entry-card entry-last-card" :class="{ 'is-empty': !recentEntry.name }" aria-live="polite">
            <header>
              <span>{{ recentEntry.name ? '最近一笔' : '等待第一笔' }}</span>
              <time v-if="recentEntry.at">{{ formatRecentAt(recentEntry.at) }}</time>
            </header>
            <template v-if="recentEntry.name">
              <div class="last-entry-main">
                <div>
                  <strong>{{ recentEntry.name }}</strong>
                  <p>{{ [recentEntry.phone || '未填写联系方式', recentEntry.type, recentEntry.relation || '未分类'].filter(Boolean).join(' · ') }}</p>
                </div>
                <b>{{ formatCurrency(recentEntry.amount) }}</b>
              </div>
              <p class="last-entry-note">{{ recentEntry.remarks || '未填写备注' }}</p>
            </template>
            <p v-else class="last-entry-placeholder">录入成功后，这里会显示姓名、电话、备注和金额，方便快速复核。</p>
            <footer>
              <span>本簿累计</span>
              <b>{{ st.giftsLoaded ? formatCurrency(displayTotal) : '读取中…' }}</b>
              <small>{{ st.giftsLoaded ? `${stats.recordCount} 笔 · ${stats.totalGivers} 位` : '正在读取' }}</small>
            </footer>
          </article>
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

            <div v-fold="entryMore" class="entry-field entry-phone">
              <label for="phone">电话 / 联系方式 <small>选填 · {{ entry.phone.length }}/40</small></label>
              <input v-model="entry.phone" id="phone" type="tel" maxlength="40" inputmode="tel" autocomplete="off" placeholder="方便之后联系" :disabled="readOnly" />
            </div>

            <div v-fold="entryMore || entryShow.remarks" class="entry-field entry-remarks">
              <label for="remarks">备注 <small>选填 · {{ entry.remarks.length }}/4000</small></label>
              <textarea v-model="entry.remarks" id="remarks" :placeholder="copy.remarksPlaceholder" rows="1" maxlength="4000" :disabled="readOnly"></textarea>
            </div>

            <div class="entry-submit-row">
              <button ref="submitButton" type="submit" id="submit-gift-btn" :disabled="readOnly">确认录入</button>
              <button type="button" id="submit-blank-btn" class="gb-blank-btn" :disabled="readOnly" title="占位一行，之后可以原位补录（Alt+S）" @click="onBlank">空白 / 跳过</button>
            </div>
          </form>
        </section>

        <section id="book-panel" class="book-panel" :aria-label="copy.bookTitle + '与汇总'">
          <header v-if="pwaAppMode && mobileTab === 'query'" class="pwa-page-heading">
            <h1>查询</h1>
            <p>按姓名、金额、关系与收款方式查找</p>
          </header>
          <header v-else-if="pwaAppMode && mobileTab === 'ledger'" class="pwa-page-heading">
            <h1>账页</h1>
            <p>{{ copy.bookTitle }} · 共 {{ pages }} 页</p>
          </header>
          <form class="book-search" @submit.prevent="onSearch">
            <div class="search-field">
              <div class="field-shell">
                <svg class="field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
                <input
                  ref="searchNameInput"
                  v-model="searchName"
                  type="search"
                  id="search-name"
                  aria-label="按姓名或电话查找"
                  placeholder="按姓名或电话查找"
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

    <!-- App 主导航把最常用的录入放在中央；查询、账页、统计和设置保持同级，低频工具收进「更多」。 -->
    <nav v-if="pwaAppMode" class="mobile-app-nav" aria-label="账簿主导航">
      <button
        id="mobile-tab-query"
        type="button"
        class="mobile-app-tab"
        :class="{ 'is-active': mobileTab === 'query' }"
        :aria-current="mobileTab === 'query' ? 'page' : undefined"
        aria-controls="pwa-query-page"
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
        aria-controls="pwa-ledger-page"
        @click="setMobileTab('ledger')"
      >
        <span class="mobile-app-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17z" /><path d="M5 17.2A2.3 2.3 0 0 1 7.3 15H19M9 8h6M9 11h4" /></svg>
        </span>
        <span>账页</span>
      </button>
      <button
        id="mobile-tab-entry"
        type="button"
        class="mobile-app-tab"
        :class="{ 'is-active': mobileTab === 'entry' }"
        :aria-current="mobileTab === 'entry' ? 'page' : undefined"
        aria-controls="pwa-entry-page"
        @click="setMobileTab('entry')"
      >
        <span class="mobile-app-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z" /><path d="M12 8v8M8 12h8" /></svg>
        </span>
        <span>录入</span>
      </button>
      <button
        id="mobile-tab-stats"
        type="button"
        class="mobile-app-tab"
        :class="{ 'is-active': mobileTab === 'stats' }"
        :aria-current="mobileTab === 'stats' ? 'page' : undefined"
        aria-controls="pwa-stats-page"
        @click="setMobileTab('stats')"
      >
        <span class="mobile-app-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 19V10M12 19V5M19 19v-6" /></svg>
        </span>
        <span>统计</span>
      </button>
      <button
        id="mobile-tab-settings"
        type="button"
        class="mobile-app-tab"
        :class="{ 'is-active': mobileTab === 'settings' }"
        :aria-current="mobileTab === 'settings' ? 'page' : undefined"
        aria-controls="pwa-settings-page"
        @click="setMobileTab('settings')"
      >
        <span class="mobile-app-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6" /></svg>
        </span>
        <span>设置</span>
      </button>
    </nav>

    <!-- 普通手机浏览器继续使用原来的快速跳转，不套用 PWA 的三视图外壳。 -->
    <div
      v-if="!pwaAppMode"
      class="mobile-jump"
      :class="{ 'is-suppressed': mobileJumpSuppressed }"
      aria-label="快速跳转"
    >
      <button type="button" @click="scrollToSection('entry')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4.5 5.5h15v13h-15zM12 8v8M8 12h8" /></svg>
        录入
      </button>
      <button type="button" @click="scrollToSection('book')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17zM9 8h6M9 11h4" /></svg>
        礼簿
      </button>
      <button type="button" @click="openStats">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 19V10M12 19V5M19 19v-6" /></svg>
        统计
      </button>
    </div>

    <!-- 录入回执：手机端礼簿在表单上方，记完一笔看不到更新；这条浮在底部，可一键回礼簿定位。 -->
    <!-- 回执只在录入或账页出现，查询、统计与设置页不占用底部操作区域。 -->
    <div v-if="receiptVisible && recentEntry.name && (!pwaAppMode || ['entry', 'ledger'].includes(mobileTab))" id="entry-receipt" class="entry-receipt" role="status">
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
import { computed, ref, reactive, watch, nextTick, onMounted, onBeforeUnmount, defineAsyncComponent } from 'vue'
import { state as st, updateSessionEvent } from '../store.js'
import { api } from '../lib/api.js'
import { openModal, confirm as showConfirm } from '../lib/modal.js'
import { categoryForEvent, copyOf, isHumanLedgerEvent } from '../lib/content.js'
import { formatCurrency, formatDate } from '../lib/crypto.js'
import { showHome, syncEventTotal, loadGiftsForCurrentEvent, loadEvents, setSyncStatus } from '../bootstrap.js'
import { toggleLargeText, verifyLedgerPassword } from '../lib/actions.js'
import {
  writeLocked, getVoiceOptions, saveVoiceOptions, soundEnabled, setSoundEnabled, motionPreference, setMotionPreference,
} from '../lib/prefs.js'
import { startRealtime, stopRealtime } from '../lib/realtime.js'
import { netState as net } from '../lib/network.js'
import { readQueue, clearAllLedgerCaches } from '../lib/offline.js'
import { pulse, afterPaint } from '../lib/feedback.js'
import { playPage } from '../lib/sound.js'
import {
  PAYMENT_OPTIONS, RELATION_OPTIONS, entry, resetEntry, bookMarkup, computeStats, pageItems,
  totalPages, amountPreview, submitGift, submitBlank, batchNote, runSearch, openGiftDetails, showQueueModal,
  openStats, openExport, openPrint, openSettings, openOcr, toggleLedgerLock, showQrDialog, fillBlank,
} from '../lib/ledger-view.js'
import { focusGiftRow } from '../lib/ledger-actions.js'
import { recentEntry, markRecentEntry, clearRecentEntry } from '../lib/recent-entry.js'
import { isArchived } from '../lib/archive.js'
import { pageOffsetFor, pageRangeFor } from '../lib/page-size.js'
import { openGuestProfiles, openReviewQueue, openCrossLedgerSearch } from '../lib/insights.js'
import { buildReviewQueue, filterReviewed } from '../lib/review-queue.js'
import { currentOperator, openOperatorPicker } from '../lib/operator.js'
import { isPwaAppMode } from '../lib/install.js'
import { safeImport } from '../lib/lazy.js'
import { filterGifts, parseAmountQuery } from '../lib/search-filter.js'
import { hasReturned } from '../lib/return-gift.js'
import { notify } from '../lib/notify.js'
import { buildVoiceGroups, previewVoice, resolveVoice } from '../lib/voice.js'
// 待同步中心与交账面板只在设置子页里出现：按需加载，点进对应子页时才拉取。
const OfflineQueuePanel = defineAsyncComponent(() => import('../components/OfflineQueuePanel.vue'))
const HandoverPanel = defineAsyncComponent(() => import('../components/HandoverPanel.vue'))

const dropdownOpen = ref(false)
const eventSwitchButton = ref(null)
const eventMenu = ref(null)
const pwaAppMode = isPwaAppMode()
const mobileTab = ref('entry')
const managementView = ref('overview')
const managementSaving = ref(false)
const managementError = ref('')
const managementTitles = {
  ledger: '账簿资料',
  voice: '语音与反馈',
  guests: '宾客入口',
  data: '现场与数据',
  queue: '待同步中心',
  handover: '现场交账',
}
const managementTitle = computed(() => managementTitles[managementView.value] || '设置')
const managementForm = reactive({
  name: '',
  ceremonyDate: '',
  ceremonyTime: '00:00',
  startDate: '',
  startTime: '00:00',
  endDate: '',
  endTime: '23:59',
  location: '',
  note: '',
  perPage: 12,
  voiceEnabled: true,
  voiceName: '',
  minSpeechAmount: 0,
  voiceRate: 1,
  voiceVolume: 1,
  soundEnabled: true,
  motionFull: false,
})
// 为 PWA 设置页生成与本机能力一致的音色分组。
const managementVoiceGroups = computed(() => {
  const groups = buildVoiceGroups(managementForm.voiceName).groups
  if (!managementForm.voiceName || groups.some((group) => group.options.some((option) => option.value === managementForm.voiceName))) {
    return groups
  }
  return [
    {
      label: '账簿当前音色',
      options: [{ value: managementForm.voiceName, label: `${managementForm.voiceName}（当前设备未确认）` }],
    },
    ...groups,
  ]
})
const mobileMoreOpen = ref(false)
const browserToolsOpen = ref(false)
const submitButton = ref(null)
const mobileJumpSuppressed = ref(false)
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
const pwaSearchTerm = ref('')
const pwaSearchAmount = ref('')
const pwaFilterOpen = ref(false)
const operatorName = ref(currentOperator(st.family?.id))
const reviewTick = ref(0)

// 打开手机「更多工具」抽屉，并把焦点移到关闭按钮。
async function openMobileTools() {
  mobileMoreOpen.value = true
  await nextTick()
  // 每次重新打开都回到首行，避免上次键盘浏览留下的滚动位置遮住顶部动作。
  mobileToolsPanel.value?.scrollTo({ top: 0, behavior: 'auto' })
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
  if (tab === 'settings') {
    managementView.value = 'overview'
    syncManagementForm()
  }
  await nextTick()
  if (tab === 'query') searchNameInput.value?.focus({ preventScroll: true })
  window.scrollTo({ top: 0, behavior: 'auto' })
}

// 点击抽屉里的业务按钮后先收起抽屉，让后续弹窗独占界面。
function onMobileToolAction(event) {
  if (event.target.closest?.('.main-tool, .pwa-action-sheet-grid button')) closeMobileTools(false)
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
// 电话始终放在“更多选项”里，因此折叠入口需要保留。
const hiddenFieldCount = computed(() => 1)
const foldSummary = computed(() => {
  const hidden = []
  if (!entryShow.type) hidden.push('收款方式')
  if (!entryShow.relation) hidden.push('关系')
  if (!entryShow.remarks) hidden.push('备注')
  hidden.push('电话')
  return hidden.length === 4 ? '收款方式 · 关系 · 备注 · 电话' : `折叠：${hidden.join(' · ')}`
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
// 顶部 App 栏用简短分类名提示当前账簿属于红事、白事还是自定义场景。
const categoryName = computed(() => ({ red: '红事', white: '白事', custom: '自定义' })[categoryForEvent(st.currentEvent, st.homeCategory)] || '账簿')
const canUseGuestProfiles = computed(() => isHumanLedgerEvent(st.currentEvent))
const queueTick = ref(0)
const queueCount = computed(() => {
  queueTick.value
  return readQueue().length
})
const items = computed(() => pageItems())
const pages = computed(() => totalPages())
const stats = computed(() => computeStats(st.gifts))
const statsPaymentRows = computed(() => {
  const total = Math.max(Number(stats.value.totalAmount) || 0, 0)
  return PAYMENT_OPTIONS.map((label) => {
    const amount = Number(stats.value.byType?.[label]) || 0
    return { label, amount, ratio: total > 0 ? amount / total : 0 }
  })
})
const statsRelationRows = computed(() => {
  const total = Math.max(Number(stats.value.totalAmount) || 0, 0)
  return Object.entries(stats.value.byRelation || {})
    .map(([label, amount]) => ({
      label,
      amount: Number(amount) || 0,
      ratio: total > 0 ? (Number(amount) || 0) / total : 0,
    }))
    .sort((a, b) => b.amount - a.amount)
})
const eventDisplayId = computed(() => {
  const raw = String(st.currentEvent?.displayId || '').trim()
  return raw ? raw.padStart(3, '0').slice(-3) : '—'
})

// 打开账簿时用真实的最新记录初始化回执，而不只依赖本次页面会话。
let recentInitializedEvent = ''
watch(
  () => [st.currentEvent?.id, st.giftsLoaded, st.gifts.length],
  () => {
    const eventId = st.currentEvent?.id
    if (!eventId || !st.giftsLoaded || recentInitializedEvent === eventId) return
    recentInitializedEvent = eventId
    let index = -1
    for (let i = st.gifts.length - 1; i >= 0; i -= 1) {
      if (st.gifts[i]?.data && st.gifts[i].data.kind !== 'blank') {
        index = i
        break
      }
    }
    if (index < 0) {
      clearRecentEntry()
      return
    }
    const data = st.gifts[index].data
    markRecentEntry({
      index,
      name: data.name,
      amount: data.amount,
      phone: data.phone,
      relation: data.relation,
      type: data.type,
      remarks: data.remarks,
    })
  },
  { immediate: true },
)
const isSiteAdmin = computed(() => Boolean(st.family?.admin))
const canEditFamily = computed(() => st.family?.canEdit !== false && st.family?.role !== 'viewer')
const canManageFamily = computed(() => Boolean(st.family?.canManage) || st.family?.role === 'admin')
const familyRoleLabel = computed(() => ({
  admin: '家庭管理员',
  editor: '录入员',
  viewer: '只读成员',
}[st.family?.role] || (canManageFamily.value ? '家庭管理员' : '家庭成员')))
// 结簿归档与手动锁定共用一套禁用逻辑，但只读横幅单独提示、不遮住礼簿。
const readOnly = computed(() => st.locked || isArchived() || !canEditFamily.value)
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
const pwaAmountQuery = computed(() => parseAmountQuery(pwaSearchAmount.value))
const pwaAmountInvalid = computed(() => pwaAmountQuery.value.kind === 'invalid')
// App 查询默认只渲染最近 50 条：整本账簿上千行时，全量行会把首屏和滚动都拖慢。
const PWA_QUERY_PAGE_SIZE = 50
const pwaQueryLimit = ref(PWA_QUERY_PAGE_SIZE)
const pwaHasFilters = computed(() => Boolean(
  pwaSearchTerm.value || pwaSearchAmount.value || searchRelation.value || searchType.value || searchUnreturned.value,
))
// 清空全部查询条件，回到“最近记录”。
function clearPwaFilters() {
  pwaSearchTerm.value = ''
  pwaSearchAmount.value = ''
  searchRelation.value = ''
  searchType.value = ''
  searchUnreturned.value = false
}
const pwaQueryMatches = computed(() => {
  if (pwaAmountInvalid.value) return []
  return filterGifts(st.gifts, pwaSearchTerm.value, pwaAmountQuery.value, {
    unreturned: searchUnreturned.value,
    relation: searchRelation.value,
    type: searchType.value,
    hasReturned,
  }).filter((gift) => gift.data?.kind !== 'blank')
})
const pwaQueryResults = computed(() => pwaQueryMatches.value.slice(0, pwaQueryLimit.value))
// 条件变化后收起“加载更多”，避免沿用上一次的展开长度。
watch([pwaSearchTerm, pwaSearchAmount, searchRelation, searchType, searchUnreturned], () => {
  pwaQueryLimit.value = PWA_QUERY_PAGE_SIZE
})

const pwaPageRows = computed(() => {
  const offset = pageOffsetFor(st.currentPage, st.gifts.length)
  return items.value.map((gift, index) => ({
    gift,
    index: offset + index,
    isBlank: gift?.data?.kind === 'blank',
  }))
})
const eventSub = computed(() => {
  const ev = st.currentEvent || {}
  const date = formatDate(ev.startDateTime)
  return [ev.template, date, ev.location].filter(Boolean).join(' · ')
})

// 执行 App 查询并收起软键盘，让结果列表直接接管当前页面。
function submitPwaSearch() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  // 每次按下搜索都从最近 50 条重新开始，避免沿用上一次展开的长度。
  pwaQueryLimit.value = PWA_QUERY_PAGE_SIZE
  document.querySelector('.pwa-record-list')?.scrollIntoView({
    behavior: reduceMotion ? 'auto' : 'smooth',
    block: 'start',
  })
}

// 打开 App 查询结果对应的完整礼金详情。
function openPwaGift(index) {
  if (Number.isInteger(index) && index >= 0) openGiftDetails(index)
}

// 生成 App 查询行和账页行共用的简短辅助信息。
function pwaRecordMeta(record) {
  const data = record?.data || record
  return [data.phone, data.type || '未填方式', data.relation || '未分类', data.remarks || ''].filter(Boolean).join(' · ')
}

// 把最近一笔的保存时间格式化为现场易读的短文本。
function formatRecentAt(value) {
  if (!value) return ''
  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return ''
  return at.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
}

// 列出账页行需要显示的异常、回礼和同步状态。
function pwaRecordFlags(gift) {
  const data = gift?.data
  if (!data || data.kind === 'blank') return []
  return [
    hasReturned(data) ? '已回礼' : '',
    Array.isArray(data.history) && data.history.length ? '已修改' : '',
    gift.pending ? '待同步' : '',
  ].filter(Boolean)
}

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
    // PWA 账页较长：翻页后把工具栏和本页第一条记录带回视口，
    // 否则用户在列表底部点“下一页”时会误以为内容没有变化。
    if (pwaAppMode) {
      nextTick(() => {
        const page = document.getElementById('pwa-ledger-page')
        page?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
      })
    }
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

// 提交按钮靠近固定快捷条时暂时收起快捷条，避免遮住最后的确认动作。
function syncMobileJumpVisibility() {
  if (pwaAppMode) return
  const button = submitButton.value
  const jump = document.querySelector('.mobile-jump')
  if (!button || !jump) {
    mobileJumpSuppressed.value = false
    return
  }
  const buttonRect = button.getBoundingClientRect()
  const jumpRect = jump.getBoundingClientRect()
  const overlaps = buttonRect.bottom > jumpRect.top - 8
    && buttonRect.top < jumpRect.bottom + 8
    && buttonRect.bottom > 0
    && buttonRect.top < window.innerHeight
  mobileJumpSuppressed.value = overlaps
}

// 「在礼簿中查看」：翻到那一页并把它滚到视野中间，闪一下做定位。
// 关闭录入回执并定位到最近保存的礼金行。
async function revealRecent() {
  receiptVisible.value = false
  if (pwaAppMode) {
    mobileTab.value = 'ledger'
    await nextTick()
    document.querySelector('.pwa-ledger-row.is-recent')?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'center',
    })
    return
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

// 宾客扫码登记、来访登记与公开域名只在「宾客入口」子页里使用：按需加载面板模块。
// 打开宾客扫码登记面板。
async function openGuestEntry() {
  const mod = await safeImport(() => import('../lib/guest-entry.js'), '宾客扫码登记')
  if (mod) return mod.openGuestPanel(st.currentEvent)
}

// 打开来访登记面板。
async function openVisitEntry() {
  const mod = await safeImport(() => import('../lib/visit-panel.js'), '来访登记')
  if (mod) return mod.openVisitPanel(st.currentEvent)
}

// 打开公开访问域名设置面板。
async function openPublicURL() {
  const mod = await safeImport(() => import('../lib/public-url-settings.js'), '公开访问域名')
  if (mod) return mod.openPublicURLSettings()
}

// 把 ISO 日期时间拆成日期输入框和时间输入框需要的两段。
function splitDateTime(value) {
  const raw = String(value || '')
  if (!raw) return { date: '', time: '' }
  const [date = '', time = ''] = raw.split('T')
  return { date, time: time.slice(0, 5) }
}

// 合并日期与时间；缺日期时返回空值，缺时间时由调用方提供默认时间。
function joinDateTime(date, time, fallback = '00:00') {
  return date ? `${date}T${time || fallback}` : ''
}

// 从当前账簿同步管理表单，避免页面切换后仍显示上一个账簿的旧值。
function syncManagementForm() {
  const ev = st.currentEvent || {}
  const ceremony = splitDateTime(ev.ceremonyAt)
  const start = splitDateTime(ev.startDateTime)
  const end = splitDateTime(ev.endDateTime)
  managementForm.name = ev.name || ''
  managementForm.ceremonyDate = ceremony.date
  managementForm.ceremonyTime = ceremony.time || '00:00'
  managementForm.startDate = start.date
  managementForm.startTime = start.time || '00:00'
  managementForm.endDate = end.date
  managementForm.endTime = end.time || '23:59'
  managementForm.location = ev.location || ''
  managementForm.note = ev.note || ''
  managementForm.perPage = [8, 10, 12].includes(Number(ev.perPage)) ? Number(ev.perPage) : 12
  managementForm.voiceEnabled = ev.voiceEnabled !== false
  managementForm.voiceName = ev.voiceName || ''
  managementForm.minSpeechAmount = Number(ev.minSpeechAmount) || 0
  const voice = getVoiceOptions()
  managementForm.voiceRate = voice.rate
  managementForm.voiceVolume = voice.volume
  managementForm.soundEnabled = soundEnabled()
  managementForm.motionFull = motionPreference() === 'full'
  managementError.value = ''
}

// 在设置总览与各分类页之间切换，并回到新页面顶部。
async function openManagementView(view) {
  managementView.value = view
  managementError.value = ''
  if (view === 'ledger' || view === 'voice') syncManagementForm()
  await nextTick()
  document.getElementById('pwa-settings-page')?.scrollTo({ top: 0, behavior: 'auto' })
  window.scrollTo({ top: 0, behavior: 'auto' })
}

// 从现场工具直接进入账簿资料，不再打开旧的设置弹窗。
function openLedgerSettingsFromTools() {
  closeMobileTools(false)
  mobileTab.value = 'settings'
  void openManagementView('ledger')
}

// 从顶栏队列角标直接打开独立待同步中心，避免把状态塞进弹窗。
function openQueueCenter() {
  closeMobileTools(false)
  mobileTab.value = 'settings'
  void openManagementView('queue')
}

// 统一保存账簿管理字段，并同步当前会话和页面显示。
async function persistManagementFields(payload) {
  if (managementSaving.value) return false
  managementSaving.value = true
  managementError.value = ''
  try {
    const result = await api.updateEvent(st.currentEvent.id, payload)
    st.currentEvent = { ...st.currentEvent, ...payload, ...(result.data || {}) }
    updateSessionEvent(st.currentEvent)
    notify.success('设置已保存', '', { duration: 2200 })
    return true
  } catch (error) {
    managementError.value = error.message || '保存失败，请稍后重试'
    return false
  } finally {
    managementSaving.value = false
  }
}

// 校验日期顺序后保存账簿名称、时间、地点、备注与分页偏好。
async function saveManagementLedger() {
  const name = managementForm.name.trim()
  const start = joinDateTime(managementForm.startDate, managementForm.startTime)
  const end = joinDateTime(managementForm.endDate, managementForm.endTime, '23:59')
  if (!name) {
    managementError.value = '账簿名称不能为空'
    return
  }
  if (start && end && new Date(start) >= new Date(end)) {
    managementError.value = '开始时间必须早于结束时间'
    return
  }
  await persistManagementFields({
    name,
    location: managementForm.location.trim(),
    note: managementForm.note.trim(),
    ceremonyAt: joinDateTime(managementForm.ceremonyDate, managementForm.ceremonyTime),
    startDateTime: start,
    endDateTime: end,
    perPage: managementForm.perPage,
  })
}

// 把语音与反馈页面的设备级偏好写回本机。
function applyManagementFeedbackPrefs() {
  saveVoiceOptions({
    rate: Math.min(2, Math.max(0.5, Number(managementForm.voiceRate) || 1)),
    volume: Math.min(1, Math.max(0, Number(managementForm.voiceVolume) || 0)),
  })
  setSoundEnabled(Boolean(managementForm.soundEnabled))
  setMotionPreference(managementForm.motionFull ? 'full' : 'system')
}

// 按当前草稿试听音色，并明确提示未安装的语音包。
function previewManagementVoice() {
  managementError.value = ''
  applyManagementFeedbackPrefs()
  const match = resolveVoice(managementForm.voiceName)
  if (match.status === 'unsupported') {
    managementError.value = '当前浏览器不支持语音播报'
    return
  }
  if (managementForm.voiceName && match.status !== 'ready') {
    managementError.value = match.message || '本机尚未安装这个音色'
    return
  }
  if (!previewVoice(managementForm.voiceName, '礼金到账，感谢您的祝福。')) {
    managementError.value = '语音服务暂时不可用，请稍后再试'
  }
}

// 保存这本账簿的语音开关、音色、金额门槛和本机反馈偏好。
async function saveManagementVoice() {
  const saved = await persistManagementFields({
    voiceEnabled: Boolean(managementForm.voiceEnabled),
    voiceName: managementForm.voiceName.trim(),
    minSpeechAmount: Math.max(0, Number(managementForm.minSpeechAmount) || 0),
  })
  if (saved) applyManagementFeedbackPrefs()
}

// 在当前设置子页内切换结簿状态，只有不可逆性提示使用确认框。
function toggleManagementArchive() {
  const next = !isArchived()
  if (next && queueCount.value > 0) {
    managementError.value = `还有 ${queueCount.value} 笔记录待同步，请同步后再结簿`
    return
  }
  showConfirm(
    next ? '结簿归档' : '解除结簿',
    next ? '结簿后账簿变为只读，记录仍可查看、统计和导出；红事账簿仍可登记与撤销回礼。确定吗？' : '解除后可以继续录入和修改。确定吗？',
    async () => {
      try {
        const archivedAt = next ? new Date().toISOString() : ''
        const result = await api.updateEvent(st.currentEvent.id, { archived: next, archivedAt })
        st.currentEvent = { ...st.currentEvent, archived: next, archivedAt, ...(result.data || {}) }
        updateSessionEvent(st.currentEvent)
        notify.success(next ? '已结簿归档' : '已解除结簿', next ? '现在只能查看、统计和导出；回礼仍可登记与撤销。' : '账簿已恢复录入。')
      } catch (error) {
        managementError.value = error.message || '操作失败，请稍后重试'
      }
    },
  )
}
// 打开操作人选择器并记录本次录入的操作人。
const chooseOperator = () => openOperatorPicker(st.family?.id, (name) => {
  operatorName.value = name
})

// 执行账簿菜单中的切换、设置或删除操作。
function menu(action) {
  dropdownOpen.value = false
  if (action === 'switch') return showHome()
  if (action === 'edit' && pwaAppMode) {
    mobileTab.value = 'settings'
    void openManagementView('ledger')
    return
  }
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

// 队列增加、补传或放弃后刷新顶栏角标和设置页摘要。
function onQueueChanged() {
  queueTick.value += 1
}

onMounted(() => {
  screenUnmounted = false
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKeydown)
  // 页面主体在内层滚动容器中滚动时不会冒泡到 window；捕获阶段监听可
  // 让普通浏览器的快捷条及时避开确认录入按钮。
  document.addEventListener('scroll', syncMobileJumpVisibility, true)
  window.addEventListener('scroll', syncMobileJumpVisibility, { passive: true })
  window.addEventListener('resize', syncMobileJumpVisibility)
  // 手机浏览器会冻结后台页面、断掉 SSE：切回前台时主动补一次同步，
  // 不用用户手动刷新才能看到别的设备新记的礼金或改过的每页行数。
  document.addEventListener('visibilitychange', handleVisible)
  window.addEventListener('gb-review-change', onReviewChanged)
  window.addEventListener('gb-queue-changed', onQueueChanged)
  // 网络从断开恢复、或 SSE 断线重连成功时，立即补一次当前账簿的变更。
  stopNetworkWatch = watch(
    () => net.health.level,
    (level, previous) => {
      if (level === 'good' && previous && previous !== 'good') void resyncCurrent()
    },
  )
  startRealtime(onRemoteChange, () => void resyncCurrent())
  nextTick(syncMobileJumpVisibility)
  scheduleToolPrefetch()
})

// 导出与打印只在账簿里用得到。首页提前拉会白白下载几十 KB，
// 这里等用户真正进入账簿后，再在空闲时补上，点按钮时基本已经就绪。
function scheduleToolPrefetch() {
  const connection = navigator.connection
  const constrained = connection?.saveData
    || /(^|-)[23]g$/.test(String(connection?.effectiveType || ''))
    || (Number.isFinite(connection?.downlink) && connection.downlink < 2)
  if (constrained) return
  window.setTimeout(() => {
    // 空闲时并行拉起导出与打印两块重包，用户点按钮时基本已就绪。
    const load = () => {
      import('../lib/exports.js').catch(() => {})
      import('../lib/printing.js').catch(() => {})
    }
    if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 2800 })
    else window.setTimeout(load, 900)
  }, 1200)
}

onBeforeUnmount(() => {
  screenUnmounted = true
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('scroll', syncMobileJumpVisibility, true)
  window.removeEventListener('scroll', syncMobileJumpVisibility)
  window.removeEventListener('resize', syncMobileJumpVisibility)
  document.removeEventListener('visibilitychange', handleVisible)
  window.removeEventListener('gb-review-change', onReviewChanged)
  window.removeEventListener('gb-queue-changed', onQueueChanged)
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
