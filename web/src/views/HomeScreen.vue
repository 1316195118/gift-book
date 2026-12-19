<template>
  <div v-if="pwaAppMode" id="home-screen" class="pwa-home" :class="{ 'is-family-screen': homeView === 'family' }">
    <main
      class="pwa-home-main"
      :class="{
        'is-family-screen': homeView === 'family',
        'is-scroll-view': homeView !== 'home',
      }"
    >
      <div
        v-show="homeView === 'home' || homeView === 'ledgers'"
        class="pwa-home-desk"
        :class="{ 'is-library-view': homeView === 'ledgers' }"
      >
      <section v-show="homeView === 'home' || homeView === 'ledgers'" class="pwa-home-intro" aria-labelledby="pwa-home-title">
        <div class="pwa-home-title-line">
          <h1 id="pwa-home-title">{{ homeView === 'ledgers' ? '全部账簿' : `${categoryLabel}账簿` }}</h1>
          <button
            v-if="st.family"
            id="family-btn"
            type="button"
            class="pwa-home-family-inline"
            :aria-label="`当前家庭：${st.family.name}，点击切换`"
            @click="switchFamily"
          >
            <span aria-hidden="true">{{ st.family.name.slice(0, 1) }}</span>
            <b>{{ st.family.name }}</b>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 5 5 5-5 5" /></svg>
          </button>
        </div>
        <p v-if="homeView === 'home'" class="pwa-home-slogan">{{ catText.title }}</p>
        <div class="pwa-home-title-meta">
          <p class="pwa-home-count-copy">{{ homeView === 'ledgers' ? '按最近使用顺序排列' : `${homeCount} 本已建立` }}</p>
          <button type="button" class="pwa-home-help-inline" aria-label="使用说明" @click="showHelpDialog">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" />
              <path d="M9.8 9.3a2.5 2.5 0 1 1 3.8 2.1c-.9.5-1.6 1-1.6 2" />
              <path d="M12 16.6h.01" />
            </svg>
          </button>
        </div>
      </section>

      <div
        v-if="categoryOptions.length > 1"
        v-show="homeView === 'home' || homeView === 'ledgers'"
        id="cat-switch"
        class="pwa-home-categories"
        role="tablist"
        aria-label="事项分类"
      >
        <button
          v-for="option in categoryOptions"
          :key="option.key"
          type="button"
          class="cat-btn"
          :class="{ active: st.homeCategory === option.key }"
          role="tab"
          :aria-selected="st.homeCategory === option.key"
          :tabindex="st.homeCategory === option.key ? 0 : -1"
          :data-cat="option.key"
          @click="onSwitchCategory(option.key)"
          @keydown="onCategoryKeydown($event, option.key)"
        >
          {{ option.label }}
        </button>
      </div>

      <button
        v-if="homeView === 'home'"
        id="home-main-card"
        type="button"
        class="pwa-home-create choice-card"
        :aria-label="`选择${categoryLabel}场景并创建账簿`"
        @click="showTemplates(st.homeCategory)"
      >
        <span class="hero-book-art" aria-hidden="true">
          <span class="book">
            <span class="book-pages"></span>
            <span class="book-cover">
              <span class="book-stitch"></span>
              <span class="book-frame">
                <span class="book-edition">{{ isSolemn ? '肃 穆 礼 记' : isCustom ? '通 用 记 录' : '喜 事 礼 记' }}</span>
                <span class="book-seal">{{ categorySeal }}</span>
                <span class="book-title">{{ isCustom ? '账簿' : '礼簿' }}</span>
                <span class="book-rule"></span>
                <span class="book-sub">{{ isSolemn ? '肃 · 穆 · 记' : isCustom ? '事 · 有 · 据' : '壹 · 叁' }}</span>
              </span>
            </span>
          </span>
        </span>
        <span class="pwa-home-create-copy">
          <span class="choice-kicker">{{ catText.kicker }}</span>
          <strong class="choice-title">{{ catText.cardTitle }}</strong>
          <span class="choice-desc">{{ catText.cardDesc }}</span>
          <span class="choice-count">{{ st.eventsLoading && !st.eventsLoaded ? '正在读取' : `${homeCount} 本账簿` }}</span>
        </span>
        <span class="choice-go">{{ catText.go }}</span>
      </button>

      <section v-show="homeView === 'home' || homeView === 'ledgers'" class="pwa-home-recent" aria-labelledby="pwa-home-recent-title">
        <header class="pwa-home-recent-head">
          <div>
            <h2 id="pwa-home-recent-title">{{ homeView === 'ledgers' ? '全部账簿' : '最近账簿' }}</h2>
            <p>{{ homeView === 'ledgers' ? '所有账簿都在这里，打开后继续办理' : '最近使用的三本，点开即可继续' }}</p>
          </div>
          <span>{{ homeCount }} 本</span>
        </header>

        <div v-if="st.eventsError" class="pwa-home-recent-error" role="alert">
          <span>{{ st.eventsError }}</span>
          <button type="button" class="pwa-home-retry" :disabled="st.eventsLoading" @click="retryLoadEvents">重新加载</button>
        </div>

        <div
          v-if="st.eventsLoading && !st.eventsLoaded"
          class="pwa-home-recent-list"
          aria-label="正在加载最近账簿"
          aria-busy="true"
        >
          <div v-for="n in 3" :key="n" class="pwa-home-row-skeleton" aria-hidden="true">
            <i></i><span></span><span></span>
          </div>
        </div>

        <div v-else-if="visibleEvents.length" id="recent-events" ref="recentEl" class="pwa-home-recent-list">
          <article
            v-for="ev in visibleEvents"
            :key="ev.id"
            class="pwa-home-ledger recent-item"
            :class="categoryForEvent(ev)"
            @pointerdown="preloadMainView"
            @pointerenter="preloadMainView"
          >
            <button
              type="button"
              class="recent-open"
              :aria-label="`打开账簿「${ev.name || '未命名账簿'}」`"
              @click="openEvent(ev)"
              @focus="preloadMainView"
            ></button>
            <span class="pwa-home-ledger-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <path d="M6.5 4.5h8A2.5 2.5 0 0 1 17 7v12.5H8.5A2 2 0 0 1 6.5 17zM9.5 8h4.5M9.5 11.5h3" />
              </svg>
            </span>
            <span class="pwa-home-ledger-number" :aria-label="`账簿编号 ${displayIdOf(ev)}`">No.{{ displayIdOf(ev) }}</span>
            <span class="recent-body pwa-home-ledger-body">
              <span class="pwa-home-ledger-top">
                <strong :title="ev.name || '未命名账簿'">{{ ev.name || '未命名账簿' }}</strong>
                <span v-if="pendingFor(ev.id)" class="recent-pending-badge">待同步 {{ pendingFor(ev.id) }}</span>
              </span>
              <span class="pwa-home-ledger-meta">
                <span v-if="homeView === 'ledgers'">{{ templateLabel(ev) }}</span>
                <i v-if="homeView === 'ledgers'" aria-hidden="true">·</i>
                <span :title="ceremonyTitle(ev)">{{ cardDateText(ev) }}</span>
                <template v-if="ev.location">
                  <i aria-hidden="true">·</i>
                  <span class="pwa-home-ledger-location">{{ ev.location }}</span>
                </template>
              </span>
              <span class="pwa-home-ledger-note" :title="ev.note || '未填写账簿备注'">{{ ev.note || '未填写账簿备注' }}</span>
            </span>
            <span class="pwa-home-ledger-stats">
              <span>
                <small>金额</small>
                <b :class="{ 'is-long': !masked.has(ev.id) && amountText(ev).length > 11 }">{{ masked.has(ev.id) ? '¥••••' : amountText(ev) }}</b>
              </span>
              <span>
                <small>人数</small>
                <b>{{ masked.has(ev.id) ? '•• 人' : countText(ev) }}</b>
              </span>
            </span>
            <button
              type="button"
              class="eye-btn pwa-home-ledger-eye"
              :aria-pressed="masked.has(ev.id)"
              :aria-label="masked.has(ev.id) ? '显示金额与人数' : '隐藏金额与人数'"
              @click="toggleEye(ev.id)"
            >
              <svg v-if="!masked.has(ev.id)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
                <circle cx="12" cy="12" r="2.6" />
              </svg>
              <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M3 3l18 18" />
                <path d="M10.6 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.3 6.9A16.6 16.6 0 0 0 2 12s3.5 6 10 6a10.7 10.7 0 0 0 5.4-1.4" />
              </svg>
            </button>
          </article>
          <button
            v-if="homeView === 'home' && homeCount > visibleEvents.length"
            type="button"
            class="pwa-home-view-all"
            @click="homeView = 'ledgers'"
          >
            <span>查看全部账簿</span>
            <small>{{ homeCount }} 本</small>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m7 5 5 5-5 5" />
            </svg>
          </button>
        </div>

        <div v-else-if="!st.eventsError" class="pwa-home-empty">
          <span aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
              <path d="M6 4.5h8A2.5 2.5 0 0 1 16.5 7v12.5H8A2 2 0 0 1 6 17.5zM9.5 8h4M9.5 11.5h3" />
            </svg>
          </span>
          <strong>{{ homeView === 'ledgers' ? '这个分类还没有账簿' : '还没有账簿' }}</strong>
          <p>{{ homeView === 'ledgers' ? '回到首页后可以新建一本。' : '从上方新建一本，开始登记第一笔心意。' }}</p>
        </div>
      </section>

      <section v-show="homeView === 'home' || homeView === 'ledgers'" class="pwa-home-overview" aria-label="当前分类累计">
        <header>
          <strong>本类累计</strong>
          <span>{{ homeCount }} 本账簿</span>
        </header>
        <div>
          <span><small>登记礼金</small><b>{{ formatCurrency(homeDeskTotals.amount) }}</b></span>
          <span><small>来宾人次</small><b>{{ homeDeskTotals.gifts.toLocaleString('zh-CN') }}</b></span>
          <span><small>最近编号</small><b>No.{{ homeDeskTotals.latestId || '—' }}</b></span>
        </div>
      </section>

      <nav v-show="homeView === 'home' || homeView === 'ledgers'" class="pwa-home-quick" aria-label="首页快捷操作">
        <button type="button" @click="showTemplates(st.homeCategory)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          新建账簿
        </button>
        <button type="button" @click="homeView = 'ledgers'">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17z" /><path d="M9 8h6M9 11h4" /></svg>
          全部账簿
        </button>
        <button type="button" @click="showHelpDialog">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M9.8 9.3a2.5 2.5 0 1 1 3.8 2.1c-.9.5-1.6 1-1.6 2M12 16.6h.01" /></svg>
          使用说明
        </button>
      </nav>
      </div>

      <section v-if="homeView === 'family'" class="pwa-root-page pwa-family-page" :class="{ 'is-detail': Boolean(selectedFamily), 'is-activity': familyActivityOpen && !selectedFamily }" aria-labelledby="pwa-family-title">
        <template v-if="!selectedFamily && !familyActivityOpen">
          <header class="pwa-root-heading">
            <div>
              <h1 id="pwa-family-title">{{ familyAdminOpen ? '家庭管理' : '家庭' }}</h1>
              <p>{{ familyAdminOpen ? '管理员权限、家庭维护与操作留痕' : '选择一个家庭后进入管理' }}</p>
            </div>
            <div class="pwa-family-heading-actions">
              <button v-if="isSiteAdmin && !familyAdminOpen" id="pwa-family-manage" type="button" @click="familyAdminOpen = true">管理</button>
              <button v-if="familyAdminOpen" id="pwa-family-manage-back" type="button" @click="familyAdminOpen = false">返回</button>
              <button v-if="!familyAdminOpen" type="button" @click="switchFamily">切换家庭</button>
            </div>
          </header>
          <section class="pwa-family-overview" aria-label="全部家庭统计">
            <article class="pwa-family-overview-total">
              <span>全部家庭</span>
              <strong>{{ familyOverviewStats.families }}</strong>
              <small>个家庭</small>
            </article>
            <div class="pwa-family-overview-grid">
              <article><span>账簿总数</span><strong>{{ familyOverviewStats.events }}</strong><small>本</small></article>
              <article><span>最近活动</span><strong>{{ familyOverviewStats.recent }}</strong><small>本</small></article>
              <article><span>已备份</span><strong>{{ familyOverviewStats.backedUp }}</strong><small>个家庭</small></article>
              <article :class="{ 'is-warning': familyOverviewStats.backedUp < familyOverviewStats.families }"><span>待备份</span><strong>{{ Math.max(0, familyOverviewStats.families - familyOverviewStats.backedUp) }}</strong><small>个家庭</small></article>
            </div>
          </section>
          <section v-if="familyAdminOpen" class="pwa-root-section pwa-family-admin-section" aria-label="家庭管理工具">
            <div class="pwa-root-action-list">
              <button type="button" @click="runHomeSettingAction('family')"><span><strong>多家庭管理</strong><small>新建家庭、重置访问码与维护家庭</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('access')"><span><strong>管理员密码</strong><small>{{ st.authEnabled ? '已设置，可跨家庭管理与整站备份' : '尚未设置，多家庭模式下必须设置' }}</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('overview')"><span><strong>家庭总览</strong><small>各家庭账簿数量与最近活动</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('archives')"><span><strong>家庭归档</strong><small>查看并恢复已删除的家庭</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('audit')"><span><strong>操作记录</strong><small>家庭管理动作与登录留痕</small></span><b aria-hidden="true">›</b></button>
              <button v-if="st.authEnabled" type="button" class="is-danger" @click="runHomeSettingAction('logout')"><span><strong>退出管理员</strong><small>回到家庭选择，普通成员会话不受影响</small></span><b aria-hidden="true">›</b></button>
            </div>
          </section>
          <template v-else>
            <section class="pwa-root-section pwa-family-list-section" aria-labelledby="pwa-family-list-title">
              <header><h2 id="pwa-family-list-title">家庭</h2><p>点卡片进入管理</p></header>
              <div v-if="familyOverviewLoading" class="pwa-root-inline-state">正在读取家庭统计…</div>
              <div v-else-if="familyOverviewItems.length" class="pwa-family-list">
                <button v-for="item in familyOverviewItems" :key="item.id" type="button" :aria-label="`进入${item.name || '未命名家庭'}设置`" @click="openFamilyCard(item)">
                  <span class="pwa-family-list-seal" aria-hidden="true">{{ String(item.name || '家').slice(0, 1) }}</span>
                  <span class="pwa-family-list-copy">
                    <span class="pwa-family-list-title">
                      <strong>{{ item.name || '未命名家庭' }}</strong>
                      <i v-if="item.id === st.family?.id">当前</i>
                      <em v-if="item.isDefault">默认</em>
                      <small class="pwa-family-list-backup" :class="{ 'is-warning': !lastBackupText(item) }">{{ lastBackupText(item) ? `${lastBackupText(item)}备份` : '待备份' }}</small>
                    </span>
                    <small class="pwa-family-list-summary">{{ item.eventCount || 0 }} 本 · {{ item.hasCode ? '需码' : '免码' }} · {{ familyStats(item).giftCount }} 笔 · {{ formatCurrency(familyStats(item).totalAmount) }}</small>
                  </span>
                  <b aria-hidden="true">›</b>
                </button>
              </div>
              <div v-else class="pwa-root-inline-state" :class="{ 'is-error': familyOverviewError }">{{ familyOverviewError || '没有可显示的家庭。' }}</div>
            </section>
            <section v-if="familyActivityItems.length" class="pwa-family-activity" aria-label="最近家庭活动">
              <header>
                <strong>最近活动</strong>
                <small>最近办理的账簿</small>
                <button
                  v-if="familyActivityItems.length > 4"
                  type="button"
                  class="pwa-family-activity-more"
                  @click="familyActivityOpen = true"
                >
                  全部 {{ familyActivityItems.length }}
                </button>
              </header>
              <div class="pwa-family-activity-list">
                <article v-for="item in familyActivityItems" :key="item.id">
                  <span class="pwa-family-activity-mark" aria-hidden="true">{{ String(item.name || '簿').slice(0, 1) }}</span>
                  <span>
                    <strong>{{ item.name || '未命名账簿' }}</strong>
                    <small>{{ item.familyName || '我的家庭' }} · {{ item.createdAt ? item.createdAt.slice(0, 10) : '日期未记录' }}</small>
                  </span>
                  <b>{{ item.giftCount || 0 }} 笔</b>
                </article>
              </div>
            </section>
            <section v-else class="pwa-family-assurance" aria-label="家庭数据状态">
              <header><strong>家庭数据</strong><small>点家庭卡片进入对应管理</small></header>
              <div>
                <span><small>访问码</small><b>{{ familyProtectionStats.coded }}<i>/{{ familyProtectionStats.total }}</i></b><em>已设置</em></span>
                <span><small>数据备份</small><b>{{ familyOverviewStats.backedUp }}<i>/{{ familyOverviewStats.families }}</i></b><em>已备份</em></span>
                <span><small>当前家庭</small><b class="is-name">{{ st.family?.name || '未选择' }}</b><em>{{ st.authEnabled ? '管理员保护已开启' : '可设置管理员密码' }}</em></span>
              </div>
            </section>
          </template>
        </template>

        <template v-else-if="familyActivityOpen">
          <header class="pwa-root-heading pwa-family-detail-heading">
            <button type="button" class="pwa-family-detail-back" @click="familyActivityOpen = false">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 5-5 5 5 5" /></svg>
              家庭
            </button>
            <div><h1 id="pwa-family-title">最近活动</h1><p>共 {{ familyActivityItems.length }} 本账簿 · 按办理顺序排列</p></div>
          </header>
          <section class="pwa-family-activity pwa-family-activity-all" aria-label="全部最近家庭活动">
            <div class="pwa-family-activity-list">
              <article v-for="item in familyActivityItems" :key="item.id">
                <span class="pwa-family-activity-mark" aria-hidden="true">{{ String(item.name || '簿').slice(0, 1) }}</span>
                <span>
                  <strong>{{ item.name || '未命名账簿' }}</strong>
                  <small>{{ item.familyName || '我的家庭' }} · {{ item.createdAt ? item.createdAt.slice(0, 10) : '日期未记录' }}</small>
                </span>
                <b>{{ item.giftCount || 0 }} 笔</b>
              </article>
            </div>
          </section>
        </template>

        <template v-else>
          <header class="pwa-root-heading pwa-family-detail-heading">
            <button type="button" class="pwa-family-detail-back" @click="selectedFamily = null">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 5-5 5 5 5" /></svg>
              家庭
            </button>
            <div><h1>{{ selectedFamily.name || '未命名家庭' }}</h1><p>{{ selectedFamily.eventCount || 0 }} 本账簿 · {{ selectedFamily.hasCode ? '需访问码' : '免访问码' }}</p></div>
          </header>
          <article class="pwa-family-detail-summary">
            <span class="pwa-family-list-seal" aria-hidden="true">{{ String(selectedFamily.name || '家').slice(0, 1) }}</span>
            <div><strong>{{ formatCurrency(familyStats(selectedFamily).totalAmount) }}</strong><small>{{ familyStats(selectedFamily).giftCount }} 笔登记 · {{ selectedFamily.eventCount || 0 }} 本账簿</small><small>{{ lastBackupText(selectedFamily) ? `最近备份 ${lastBackupText(selectedFamily)}` : '尚未备份' }}</small></div>
            <i v-if="selectedFamily.id === st.family?.id">当前家庭</i>
          </article>
          <div class="pwa-family-menu-list">
            <button v-if="selectedFamily.id === st.family?.id && isSiteAdmin" type="button" @click="runHomeSettingAction('access')">
              <span class="pwa-family-menu-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 4l4 4" /></svg></span>
              <span><strong>管理员密码</strong><small>{{ st.authEnabled ? '已设置，可跨家庭管理和备份' : '尚未设置' }}</small></span><b>›</b>
            </button>
            <button v-if="selectedFamily.id === st.family?.id && isFamilyManager" type="button" @click="runHomeSettingAction('trash')">
              <span class="pwa-family-menu-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13" /></svg></span>
              <span><strong>回收站</strong><small>找回误删账簿，不覆盖现有数据</small></span><b>›</b>
            </button>
            <button v-if="selectedFamily.id === st.family?.id && isFamilyManager" type="button" @click="runHomeSettingAction('familysettings')">
              <span class="pwa-family-menu-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg></span>
              <span><strong>访问码</strong><small>{{ selectedFamily.hasCode ? '修改或取消家庭访问码' : '设置访问码' }}</small></span><b>›</b>
            </button>
            <button v-if="selectedFamily.id === st.family?.id && isFamilyManager" type="button" @click="runHomeSettingAction('familysettings')">
              <span class="pwa-family-menu-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 4.5h14v15H5zM9 8h6M9 12h6M9 16h3" /></svg></span>
              <span><strong>资料设置</strong><small>家庭名称、设备会话与其他参数</small></span><b>›</b>
            </button>
            <button v-if="selectedFamily.id === st.family?.id && isFamilyManager" type="button" @click="runHomeSettingAction('members')">
              <span class="pwa-family-menu-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3" /><path d="M3.5 19c.8-3 3-4.6 5.5-4.6s4.7 1.6 5.5 4.6M16 8h5M18.5 5.5v5" /></svg></span>
              <span><strong>家庭成员权限</strong><small>签发录入员、只读成员并撤销设备</small></span><b>›</b>
            </button>
          </div>
        </template>
      </section>

      <section
        v-if="homeView === 'settings'"
        class="pwa-root-page pwa-root-settings"
        :class="{ 'is-admin-detail': settingsAdminOpen }"
        :aria-labelledby="settingsAdminOpen ? 'pwa-settings-admin-title' : 'pwa-root-settings-title'"
      >
        <template v-if="!settingsAdminOpen">
          <header class="pwa-root-heading">
            <div><h1 id="pwa-root-settings-title">设置</h1><p>应用偏好、访问控制与数据安全</p></div>
          </header>
          <section class="pwa-root-section">
            <header><h2>应用</h2></header>
            <div class="pwa-root-action-list pwa-settings-grid">
              <button type="button" class="pwa-settings-tile" @click="runHomeSettingAction('categories')">
                <span class="pwa-settings-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h3M11 17h9M8 4v6M15 14v6" /></svg></span>
                <span class="pwa-settings-copy"><strong>首页分类</strong><small class="is-category-list">{{ enabledCategoryText }}</small></span>
                <b aria-hidden="true">›</b>
              </button>
              <button type="button" class="pwa-settings-tile" @click="runHomeSettingAction('about')">
                <span class="pwa-settings-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5" /><path d="M12 10.5v5M12 7.7h.01" /></svg></span>
                <span class="pwa-settings-copy"><strong>本机与程序</strong><small>版本与更新</small></span>
                <b aria-hidden="true">›</b>
              </button>
            </div>
          </section>
          <section v-if="isFamilyManager" class="pwa-root-section">
            <header><h2>访问与管理</h2></header>
            <div class="pwa-root-action-list pwa-settings-grid">
              <button v-if="isSiteAdmin" type="button" class="pwa-settings-tile" @click="runHomeSettingAction('publicurl')">
                <span class="pwa-settings-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5" /><path d="M3.8 12h16.4M12 3.5c2.2 2.4 3.2 5.2 3.2 8.5s-1 6.1-3.2 8.5c-2.2-2.4-3.2-5.2-3.2-8.5s1-6.1 3.2-8.5Z" /></svg></span>
                <span class="pwa-settings-copy"><strong>公开访问域名</strong><small>宾客码与来访码</small></span>
                <b aria-hidden="true">›</b>
              </button>
              <button v-if="isSiteAdmin" id="pwa-settings-admin-entry" type="button" class="pwa-settings-tile" @click="openSettingsAdmin">
                <span class="pwa-settings-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 19 6v5.2c0 4.2-2.7 7.6-7 9.3-4.3-1.7-7-5.1-7-9.3V6l7-2.5Z" /><circle cx="12" cy="10.2" r="2" /><path d="M8.8 16c.6-1.7 1.8-2.5 3.2-2.5s2.6.8 3.2 2.5" /></svg></span>
                <span class="pwa-settings-copy"><strong>管理员与家庭</strong><small>密码、家庭与审计</small></span>
                <b aria-hidden="true">›</b>
              </button>
              <button v-if="isFamilyManager" type="button" class="pwa-settings-tile" @click="runHomeSettingAction('members')">
                <span class="pwa-settings-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3" /><path d="M3.5 19c.8-3 3-4.6 5.5-4.6s4.7 1.6 5.5 4.6M16 8h5M18.5 5.5v5" /></svg></span>
                <span class="pwa-settings-copy"><strong>家庭成员权限</strong><small>签发或撤销录入设备</small></span>
                <b aria-hidden="true">›</b>
              </button>
            </div>
          </section>
          <section v-if="isFamilyManager" class="pwa-root-section">
            <header><h2>数据与备份</h2><p>先确认备份健康，再按需要导出或恢复</p></header>
            <div class="pwa-root-action-list pwa-settings-grid">
              <button type="button" class="pwa-settings-tile" @click="runHomeSettingAction('backuphealth')">
                <span class="pwa-settings-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 19 6v5.2c0 4.2-2.7 7.6-7 9.3-4.3-1.7-7-5.1-7-9.3V6l7-2.5Z" /><path d="m8.8 12 2 2 4.5-4.5" /></svg></span>
                <span class="pwa-settings-copy"><strong>备份健康</strong><small>任务与磁盘状态</small></span>
                <b aria-hidden="true">›</b>
              </button>
              <button type="button" class="pwa-settings-tile" @click="runHomeSettingAction('familybackup')">
                <span class="pwa-settings-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7.5h14v11H5zM8 7.5V5h8v2.5M9 12h6M9 15h4" /></svg></span>
                <span class="pwa-settings-copy"><strong>家庭备份</strong><small>当前家庭数据</small></span>
                <b aria-hidden="true">›</b>
              </button>
              <button v-if="isSiteAdmin" type="button" class="pwa-settings-tile is-wide" @click="runHomeSettingAction('backup')">
                <span class="pwa-settings-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></svg></span>
                <span class="pwa-settings-copy"><strong>整站备份与恢复</strong><small>全部家庭与换机恢复</small></span>
                <b aria-hidden="true">›</b>
              </button>
            </div>
          </section>
          <aside class="pwa-settings-context" aria-label="当前应用状态">
            <span><small>运行版本</small><strong>v{{ st.version || '—' }}</strong></span>
            <span><small>当前家庭</small><strong>{{ st.family?.name || '未选择' }}</strong></span>
            <span><small>安装形态</small><strong>PWA App</strong></span>
          </aside>
        </template>

        <template v-else>
          <header class="pwa-root-heading pwa-settings-admin-heading">
            <button id="pwa-settings-admin-back" type="button" @click="closeSettingsAdmin">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 5-5 5 5 5" /></svg>
              设置
            </button>
            <div><h1 id="pwa-settings-admin-title">管理员与家庭</h1><p>{{ st.authEnabled ? '管理员保护已开启' : '尚未设置管理员密码' }} · {{ st.family?.name || '当前家庭' }}</p></div>
          </header>
          <section id="pwa-settings-admin" class="pwa-root-section pwa-settings-admin" aria-label="管理员与家庭工具">
            <div class="pwa-root-action-list pwa-settings-admin-list">
              <button type="button" @click="runHomeSettingAction('access')"><span><strong>管理员密码</strong><small>{{ st.authEnabled ? '修改密码，跨家庭管理' : '设置密码后才能保护多家庭数据' }}</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('family')"><span><strong>多家庭管理</strong><small>新建、改码、开放与删除家庭</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('overview')"><span><strong>家庭总览</strong><small>账簿数量、登记金额与最近活动</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('archives')"><span><strong>家庭归档</strong><small>查看并恢复已删除的家庭</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('trash')"><span><strong>家庭回收站</strong><small>找回当前家庭误删的账簿</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('familysettings')"><span><strong>当前家庭设置</strong><small>家庭名称、访问码与设备会话</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('members')"><span><strong>家庭成员权限</strong><small>签发录入员、只读成员并撤销设备</small></span><b aria-hidden="true">›</b></button>
              <button type="button" @click="runHomeSettingAction('audit')"><span><strong>操作记录</strong><small>家庭管理、登录与恢复操作留痕</small></span><b aria-hidden="true">›</b></button>
              <button v-if="st.authEnabled" type="button" class="is-danger" @click="runHomeSettingAction('logout')"><span><strong>退出管理员</strong><small>普通家庭成员会话不受影响</small></span><b aria-hidden="true">›</b></button>
            </div>
          </section>
        </template>
      </section>
    </main>

    <nav class="pwa-home-nav" aria-label="家庭页导航">
      <button type="button" :class="{ 'is-active': homeView === 'home' }" :aria-current="homeView === 'home' ? 'page' : undefined" @click="homeView = 'home'">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 4.5h9.5A2.5 2.5 0 0 1 17 7v12.5H7.5A2.5 2.5 0 0 1 5 17z" />
          <path d="M8.5 8h5M8.5 11.5h4" />
        </svg>
        <span>首页</span>
      </button>
      <button type="button" :class="{ 'is-active': homeView === 'ledgers' }" :aria-current="homeView === 'ledgers' ? 'page' : undefined" @click="homeView = 'ledgers'">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6 4.5h10A2 2 0 0 1 18 6.5v14H8A2 2 0 0 1 6 18.5z" />
          <path d="M9 8h6M9 11.5h6M9 15h4" />
        </svg>
        <span>账簿</span>
      </button>
      <button type="button" :class="{ 'is-active': homeView === 'family' }" :aria-current="homeView === 'family' ? 'page' : undefined" @click="homeView = 'family'">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="9" cy="8" r="3" />
          <circle cx="17" cy="9.5" r="2" />
          <path d="M3.5 19c.7-3 3-4.6 5.5-4.6s4.8 1.6 5.5 4.6M14.5 19c.4-2 1.8-3.4 3.8-3.4 1.8 0 3.1 1.2 3.7 2.8" />
        </svg>
        <span>家庭</span>
      </button>
      <button id="home-settings-btn" type="button" :class="{ 'is-active': homeView === 'settings' }" :aria-current="homeView === 'settings' ? 'page' : undefined" @click="homeView = 'settings'">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6" />
        </svg>
        <span>设置</span>
      </button>
    </nav>
  </div>

  <div v-else id="home-screen" class="home-screen-wrap">
    <div class="home-inner">
      <header class="home-topbar">
        <div class="home-brand">
          <span class="seal" aria-hidden="true">{{ isCustom ? '记' : '礼' }}</span>
          <span class="home-brand-copy">
            <strong>随身账房</strong>
            <small>本地礼金账簿</small>
          </span>
        </div>
        <div v-if="categoryOptions.length > 1" class="cat-switch" id="cat-switch" role="tablist" aria-label="事项分类">
          <button
            v-for="option in categoryOptions"
            :key="option.key"
            type="button"
            class="cat-btn"
            :class="{ active: st.homeCategory === option.key }"
            role="tab"
            :aria-selected="st.homeCategory === option.key"
            :tabindex="st.homeCategory === option.key ? 0 : -1"
            :data-cat="option.key"
            @click="onSwitchCategory(option.key)"
            @keydown="onCategoryKeydown($event, option.key)"
          >
{{ option.label }}
</button>
        </div>
        <div class="home-top-actions">
          <button type="button" class="home-help-btn" id="home-settings-btn" @click="showHomeSettings">设置</button>
          <button v-if="st.family" type="button" class="home-help-btn family-chip" id="family-btn" :title="`当前家庭：${st.family.name}，点击切换`" @click="switchFamily">
            <span class="family-chip-name">{{ st.family.name }}</span><span class="family-chip-sub">切换</span>
          </button>
        </div>
      </header>

      <section class="home-hero">
        <div class="hero-copy">
          <span class="home-eyebrow"><i aria-hidden="true"></i>家庭礼簿 · 数据留在自己的设备</span>
          <h1 id="home-title">{{ catText.title }}</h1>
        </div>
        <div class="hero-support">
          <div class="sub" id="home-sub">{{ catText.sub }}</div>
          <div class="home-trust" aria-label="本地部署、加密存储、便捷导出">
            <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="4" y="4" width="16" height="6" rx="2" /><rect x="4" y="14" width="16" height="6" rx="2" /><path d="M7 7h.01M7 17h.01M11 7h6M11 17h6" stroke-linecap="round" /></svg>本地部署</span>
            <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" stroke-linecap="round" /></svg>加密存储</span>
            <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" stroke-linecap="round" stroke-linejoin="round" /></svg>便捷导出</span>
          </div>
        </div>
      </section>

      <section v-if="homeCount" class="home-glance" aria-label="当前分类账簿概览">
        <span class="home-glance-label">本类累计</span>
        <strong class="home-glance-amount">{{ formatCurrency(homeDeskTotals.amount) }}</strong>
        <span class="home-glance-meta">{{ homeCount }} 本账簿 · {{ homeDeskTotals.gifts.toLocaleString('zh-CN') }} 位来宾 · 最近编号 No.{{ homeDeskTotals.latestId || '—' }}</span>
      </section>

      <div class="choice-grid">
        <div class="choice-card" id="home-main-card" role="button" tabindex="0" :aria-label="`选择${categoryLabel}场景并创建账簿`" @click="showTemplates(st.homeCategory)" @keydown.enter.prevent="showTemplates(st.homeCategory)" @keydown.space.prevent="showTemplates(st.homeCategory)">
          <div class="hero-book-art" aria-hidden="true">
            <div class="book">
              <div class="book-pages"></div>
              <div class="book-cover">
                <div class="book-stitch"></div>
                <div class="book-frame">
                  <span class="book-edition">{{ isSolemn ? '肃 穆 礼 记' : isCustom ? '通 用 记 录' : '喜 事 礼 记' }}</span>
                  <span class="book-seal">{{ isSolemn ? '奠' : isCustom ? '记' : '囍' }}</span>
                  <span class="book-title">{{ isCustom ? '账簿' : '礼簿' }}</span>
                  <span class="book-rule"></span>
                  <span class="book-sub">{{ isSolemn ? '肃 · 穆 · 记' : isCustom ? '事 · 有 · 据' : '壹 · 叁' }}</span>
                </div>
              </div>
            </div>
          </div>
          <div>
            <div class="choice-kicker">{{ catText.kicker }}</div>
            <div class="choice-title">{{ catText.cardTitle }}</div>
            <div class="choice-desc">{{ catText.cardDesc }}</div>
            <div class="choice-count">{{ st.eventsLoading && !st.eventsLoaded ? '正在读取' : `${homeCount} 本账簿` }}</div>
          </div>
          <div class="choice-go">{{ catText.go }}</div>
        </div>

        <aside class="home-side" aria-label="使用提示">
          <div class="home-side-kicker">三步开始</div>
          <ol class="home-side-steps">
            <li><span>01</span><div><b>选择场景</b><small>{{ copy.stepScene }}</small></div></li>
            <li><span>02</span><div><b>建立账簿</b><small>填写起止时间与地点，管理密码可选</small></div></li>
            <li><span>03</span><div><b>登记与导出</b><small>{{ copy.stepEntry }}</small></div></li>
          </ol>
          <button type="button" class="home-side-help" @click="showHelpDialog">2 分钟了解如何开始</button>
        </aside>
      </div>

      <div v-if="st.eventsError" class="home-inline-error" role="alert">
        <span>{{ st.eventsError }}</span>
        <button type="button" class="home-inline-retry" :disabled="st.eventsLoading" @click="retryLoadEvents">重新加载</button>
      </div>

      <template v-if="showRecentSection">
        <div class="section-head recent-head">
          <div class="recent-head-title">
            <h2>最近账簿</h2>
            <span class="section-note">打开后自动汇总金额与人数</span>
          </div>
          <div class="recent-nav" id="recent-nav">
            <span class="recent-nav-hint">左右滑动查看</span>
            <button type="button" class="recent-arrow" id="recent-prev" aria-label="上一组账簿" :disabled="!canPrev" @click="scrollRecent(-1)">‹</button>
            <button type="button" class="recent-arrow" id="recent-next" aria-label="下一组账簿" :disabled="!canNext" @click="scrollRecent(1)">›</button>
          </div>
        </div>

        <div ref="recentEl" id="recent-events" class="recent-list" :aria-busy="st.eventsLoading && !st.eventsLoaded">
          <div v-if="st.eventsLoading && !st.eventsLoaded" class="recent-skeleton-group" aria-label="正在加载最近账簿">
            <div v-for="n in 3" :key="n" class="recent-skeleton" aria-hidden="true">
              <span class="sk-line w60"></span>
              <span class="sk-line w40"></span>
              <span class="sk-line w80"></span>
            </div>
          </div>
          <article
            v-for="ev in recentEvents"
            :key="ev.id"
            class="recent-item"
            :class="categoryForEvent(ev)"
            @pointerenter="preloadMainView"
          >
            <button
              type="button"
              class="recent-open"
              :aria-label="`打开账簿「${ev.name || '未命名账簿'}」`"
              @click="openEvent(ev)"
              @focus="preloadMainView"
            ></button>
            <div class="recent-body">
              <div class="recent-top">
                <div class="rn">{{ ev.name || '未命名账簿' }}</div>
                <div class="recent-meta">
                  <span v-if="pendingFor(ev.id)" class="recent-pending-badge">待同步 {{ pendingFor(ev.id) }}</span>
                  <span v-if="ev.displayId" class="ledger-no">No.{{ displayIdOf(ev) }}</span>
                </div>
              </div>
              <div class="rd">
                <span class="rd-date" :title="ceremonyTitle(ev)">{{ cardDateText(ev) }}</span>
                <span v-if="ev.location" class="rd-dot">·</span>
                <span v-if="ev.location" class="rd-loc">{{ ev.location }}</span>
              </div>
              <div class="rfoot">
                <span class="rtag">{{ templateLabel(ev) }}</span>
                <div class="recent-money">
                  <span class="rm-value" :class="{ hidden: masked.has(ev.id) }"><span class="rm-count">{{ countText(ev) }}</span><span class="rm-amount">{{ amountText(ev) }}</span></span>
                  <span class="rm-mask" :class="{ hidden: !masked.has(ev.id) }"><span>••• 人</span><span>¥••••</span></span>
                  <button type="button" class="eye-btn" :aria-pressed="masked.has(ev.id)" :aria-label="masked.has(ev.id) ? '显示金额与人数' : '隐藏金额与人数'" @click="toggleEye(ev.id)">
                    <svg v-if="!masked.has(ev.id)" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2.6" /></svg>
                    <svg v-else viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 3l18 18" /><path d="M10.6 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.3 6.9A16.6 16.6 0 0 0 2 12s3.5 6 10 6a10.7 10.7 0 0 0 5.4-1.4" /></svg>
                  </button>
                </div>
              </div>
            </div>
          </article>
        </div>
      </template>

      <div class="home-bottom">
        <p>一笔一份心意，一簿一段时光。</p>
        <button id="home-create-btn" class="home-create-btn" @click="createNew">免费创建第一本礼簿</button>
      </div>

      <footer class="home-footer"><span>本地部署 · 自主管理</span><span>建议开启自动备份，并定期导出留底</span></footer>
      <p class="home-legal">
        <button type="button" class="home-legal-btn" @click="showLicense">© 2026 Gift Book contributors · MIT License</button>
        <span aria-hidden="true">·</span>
        <a class="home-legal-link" href="/terms">服务条款</a>
        <span aria-hidden="true">·</span>
        <a class="home-legal-link" href="/privacy">隐私政策</a>
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { state as st, CATEGORY_LABEL } from '../store.js'
import { CATEGORY_TEXT, RED_TEMPLATES, WHITE_TEMPLATES, CUSTOM_TEMPLATES, copyOf, categoryForEvent } from '../lib/content.js'
import { ceremonyLabel, daysUntilText } from '../lib/ceremony.js'
import { showTemplates, showSetup, showHelpDialog, openEvent, showLicense } from '../lib/actions.js'
import { switchCategory } from '../lib/actions.js'
import { loadEvents } from '../bootstrap.js'
import { api } from '../lib/api.js'
import { showHomeSettings, runHomeSettingAction } from '../lib/home-settings.js'
import { readQueue } from '../lib/offline.js'
import { preloadMainView } from '../lib/view-loader.js'
import { isPwaAppMode } from '../lib/install.js'
import { formatCurrency } from '../lib/format.js'

const pwaAppMode = isPwaAppMode()
const isSiteAdmin = computed(() => Boolean(st.family?.admin))
const isFamilyManager = computed(() => Boolean(st.family?.canManage) || st.family?.role === 'admin')
const recentEl = ref(null)
const homeView = ref('home')
const selectedFamily = ref(null)
const familyAdminOpen = ref(false)
const familyActivityOpen = ref(false)
const settingsAdminOpen = ref(false)
// 切换红事、白事或自定义分类，并在未保存时先确认。
function onSwitchCategory(cat) {
  if (cat === st.homeCategory) return
  switchCategory(cat)
}

// 分类是单选标签组：Tab 只停在当前项，方向键在组内移动，
// Enter / Space 再由原生按钮行为确认切换，避免方向键连续弹出确认框。
// 用方向键在分类标签组内移动焦点，并支持 Home/End。
function onCategoryKeydown(event, current) {
  const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
  if (!keys.includes(event.key)) return
  event.preventDefault()
  const options = categoryOptions.value
  if (options.length < 2) return
  const currentIndex = options.findIndex((option) => option.key === current)
  if (currentIndex < 0) return
  let nextIndex = currentIndex
  if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = options.length - 1
  else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + options.length) % options.length
  else nextIndex = (currentIndex + 1) % options.length
  document.querySelector(`#cat-switch [data-cat="${options[nextIndex].key}"]`)?.focus()
}
// 默认展示金额与人数；点眼睛才遮起来，隐私由用户自己控制
const masked = reactive(new Set())

const categoryOptions = computed(() => st.enabledCategories.map((key) => ({ key, label: CATEGORY_LABEL[key] })))
const catText = computed(() => CATEGORY_TEXT[st.homeCategory])
const copy = computed(() => copyOf(null, st.homeCategory))
const isSolemn = computed(() => st.homeCategory === 'white')
const isCustom = computed(() => st.homeCategory === 'custom')
const categoryLabel = computed(() => st.homeCategory === 'white' ? '白事' : st.homeCategory === 'custom' ? '自定义' : '红事')
const categorySeal = computed(() => st.homeCategory === 'white' ? '奠' : st.homeCategory === 'custom' ? '记' : '囍')
const enabledCategoryText = computed(() => st.enabledCategories.map((key) => CATEGORY_LABEL[key]).filter(Boolean).join('、'))

const familyOverviewItems = ref([])
const familyActivityItems = ref([])
const familyOverviewLoading = ref(false)
const familyOverviewError = ref('')
let familyOverviewLoaded = false

const currentFamilyCachedStats = computed(() => Object.values(st.cachedEvents || {}).reduce((result, event) => {
  result.giftCount += Number(event?.giftCount) || 0
  result.totalAmount += Number(event?.totalAmount) || 0
  return result
}, { giftCount: 0, totalAmount: 0 }))

// 家庭接口直接返回服务端汇总；普通成员回退到本机已加载的当前家庭账簿摘要。
function familyStats(item) {
  const cached = item?.id === st.family?.id ? currentFamilyCachedStats.value : null
  return {
    giftCount: Number(item?.giftCount ?? cached?.giftCount) || 0,
    totalAmount: Number(item?.totalAmount ?? cached?.totalAmount) || 0,
  }
}

const familyOverviewStats = computed(() => ({
  families: familyOverviewItems.value.length,
  events: familyOverviewItems.value.reduce((sum, item) => sum + (Number(item.eventCount) || 0), 0),
  gifts: familyOverviewItems.value.reduce((sum, item) => sum + familyStats(item).giftCount, 0),
  totalAmount: familyOverviewItems.value.reduce((sum, item) => sum + familyStats(item).totalAmount, 0),
  recent: familyActivityItems.value.length,
  backedUp: familyOverviewItems.value.filter((item) => Boolean([item.lastBackupAt, item.lastAutoBackupAt].filter(Boolean).sort().pop())).length,
}))
// 汇总家庭访问码覆盖情况，供家庭页底部的数据状态区使用。
const familyProtectionStats = computed(() => ({
  total: familyOverviewItems.value.length,
  coded: familyOverviewItems.value.filter((item) => Boolean(item.hasCode)).length,
}))

// 返回家庭最近备份的短文本，读取失败时不会阻断家庭列表。
const lastBackupText = (item) => {
  const latest = [item?.lastBackupAt, item?.lastAutoBackupAt].filter(Boolean).sort().pop()
  if (!latest) return ''
  const at = new Date(String(latest).replace(' ', 'T'))
  if (Number.isNaN(at.getTime())) return String(latest).slice(0, 10)
  const days = Math.max(0, Math.floor((Date.now() - at.getTime()) / 86400000))
  return days === 0 ? '今天' : `${days} 天前`
}

// 读取管理员可见的家庭总览；普通成员只显示当前家庭。
async function loadFamilyOverview() {
  if (familyOverviewLoading.value) return
  if (familyOverviewLoaded) return
  familyOverviewLoading.value = true
  familyOverviewError.value = ''
  try {
    if (st.family?.admin) {
      const [overview, activity] = await Promise.all([api.familyOverview(), api.familyActivity()])
      familyOverviewItems.value = Array.isArray(overview.data) ? overview.data : []
      familyActivityItems.value = Array.isArray(activity.data) ? activity.data : []
    } else {
      familyOverviewItems.value = st.family ? [st.family] : []
      familyActivityItems.value = []
    }
    familyOverviewLoaded = true
  } catch (error) {
    familyOverviewItems.value = st.family ? [st.family] : []
    familyOverviewError.value = error?.message || '读取家庭总览失败。'
  } finally {
    familyOverviewLoading.value = false
  }
}

// 点击家庭卡进入独立家庭菜单；具体操作只在进入这张卡后显示。
async function openFamilyCard(item) {
  selectedFamily.value = item || st.family || null
  await nextTick()
  window.scrollTo({ top: 0, behavior: 'auto' })
}

// 在设置内进入独立的管理员工具页，避免把低频管理项全部堆在设置首屏。
const openSettingsAdmin = () => {
  settingsAdminOpen.value = true
  window.scrollTo({ top: 0, behavior: 'auto' })
}

// 返回设置总览，并保留底部导航当前选中的「设置」目的地。
const closeSettingsAdmin = () => {
  settingsAdminOpen.value = false
  window.scrollTo({ top: 0, behavior: 'auto' })
}

const homeCount = computed(() => {
  return Object.values(st.cachedEvents || {}).filter((ev) => categoryForEvent(ev, st.homeCategory) === st.homeCategory).length
})

const allEvents = computed(() => {
  return Object.values(st.cachedEvents || {})
    .filter((ev) => categoryForEvent(ev, st.homeCategory) === st.homeCategory)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
})

// 普通浏览器继续显示原有的最近账簿书架。
const recentEvents = computed(() => allEvents.value.slice(0, 12))
// PWA 首页只保留最近三本，既方便继续办理，也不会让首页变成纵向账簿库。
const pwaRecentEvents = computed(() => allEvents.value.slice(0, 3))
const visibleEvents = computed(() => homeView.value === 'ledgers' ? allEvents.value : pwaRecentEvents.value)
const showRecentSection = computed(() => (st.eventsLoading && !st.eventsLoaded) || recentEvents.value.length > 0)

// 最近账簿会渲染多张卡片；一次性读取并分组待同步队列，
// 避免每张卡片都重新解析一次 localStorage。
const pendingCounts = computed(() => {
  // paintQueueCount 更新状态后让这份分组结果失效，避免一直显示旧角标。
  void st.queueCount
  const counts = new Map()
  readQueue().forEach((item) => {
    const id = String(item.eventId)
    counts.set(id, (counts.get(id) || 0) + 1)
  })
  return counts
})
// 读取指定账簿待确认的宾客登记数量。
const pendingFor = (eventId) => pendingCounts.value.get(String(eventId)) || 0

// 把账簿展示编号补齐为三位。
const displayIdOf = (ev) => String(ev.displayId || '').padStart(3, '0').slice(-3)

// 汇总当前分类已缓存的账簿，给首页提供一眼可读的现场总览。
const homeDeskTotals = computed(() => allEvents.value.reduce((result, event) => {
  result.amount += Number(event?.totalAmount) || 0
  result.gifts += Number(event?.giftCount ?? event?.totalGivers) || 0
  if (!result.latestId && event.displayId) result.latestId = displayIdOf(event)
  return result
}, { amount: 0, gifts: 0, latestId: '' }))

// 把账簿创建日期格式化为卡片使用的年/月/日。
const createdText = (ev) => (ev.createdAt ? String(ev.createdAt).slice(0, 10).replace(/-/g, '/') : '')

// 卡片优先显示「距今 N 天」；没填正期和结束日期时退回创建日期。
// 优先显示距正日期的天数，没有正日期时退回创建日期。
const cardDateText = (ev) => daysUntilText(ev) || createdText(ev)
// 把朱事或白事的日期转换成首页卡片标题。
const ceremonyTitle = (ev) => {
  const raw = ev?.ceremonyAt ? String(ev.ceremonyAt) : ev?.endDate ? String(ev.endDate) : ''
  if (!raw) return ''
  const at = new Date(ev.ceremonyAt ? raw : raw.slice(0, 10))
  if (Number.isNaN(at.getTime())) return ''
  const label = ev?.ceremonyAt ? ceremonyLabel(ev, st.homeCategory) : '账簿结束日期'
  return `${label}：${at.toLocaleString('zh-CN', { hour12: false })}`
}

// 卡片标签显示创建时选的模板类型（婚宴/寿宴/满月酒…），老账簿没有模板时退回红事/白事
// 返回账簿模板的友好名称，并为旧账簿回退到红事/白事。
const templateLabel = (ev) => {
  const raw = String(ev.template || '').trim()
  if (!raw) return categoryLabel.value
  const hit = [...RED_TEMPLATES, ...WHITE_TEMPLATES, ...CUSTOM_TEMPLATES].find((t) => t.key === raw || t.name === raw)
  return hit ? hit.name : raw
}

// 把数量格式化为紧凑的界面文本。
const countText = (ev) => {
  const value = Number(ev.giftCount ?? ev.totalGivers)
  return Number.isFinite(value) ? `${value.toLocaleString('zh-CN')} 人` : '— 人'
}

// 把金额格式化为带货币单位的展示文本。
const amountText = (ev) => {
  const total = Number(ev.totalAmount)
  // 没有金额时也要有个像样的占位，别显示成一条破折号
  if (ev.totalAmount === undefined || ev.totalAmount === null || isNaN(total)) return '¥0.00'
  return `¥${total.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// 切换账簿卡片上的隐私金额显示。
const toggleEye = (id) => (masked.has(id) ? masked.delete(id) : masked.add(id))

const canPrev = ref(false)
const canNext = ref(false)
// 根据最近账簿横向滚动位置启用或禁用左右箭头。
const syncArrows = () => {
  const el = recentEl.value
  if (!el) return
  canPrev.value = el.scrollLeft > 1
  canNext.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

// 按一屏宽度滚动最近账簿列表。
const scrollRecent = (direction) => {
  const el = recentEl.value
  if (!el) return
  el.scrollBy({ left: direction * (el.clientWidth || 320), behavior: 'smooth' })
  setTimeout(syncArrows, 320)
}

// 从首页进入新建账簿设置页。
const createNew = () => showSetup()

// 账簿列表读取失败后，用户可留在首页直接重试，不打断建账流程。
const retryLoadEvents = () => {
  loadEvents().catch(() => {})
}

// 切换家庭：清掉当前家庭会话并回到家庭门，避免把上一家的账簿带过去。
// 清除当前家庭会话并返回家庭门，避免带入上一家庭状态。
const switchFamily = async () => {
  try {
    await api.familyLogout()
  } catch {
    /* 即使退出接口失败也刷新，家庭门会重新校验 */
  }
  location.reload()
}

onMounted(() => {
  window.addEventListener('resize', syncArrows)
})

watch(
  homeView,
  (view) => {
    if (view !== 'family') {
      selectedFamily.value = null
      familyAdminOpen.value = false
      familyActivityOpen.value = false
    }
    if (view !== 'settings') settingsAdminOpen.value = false
    window.scrollTo({ top: 0, behavior: 'auto' })
    if (view === 'family') void loadFamilyOverview()
  },
)

watch(
  () => recentEvents.value.length,
  () => nextTick(syncArrows),
)

watch(
  showRecentSection,
  async (visible) => {
    if (!visible) return
    await nextTick()
    const el = recentEl.value
    if (!el) return
    el.scrollLeft = 0
    syncArrows()
    el.addEventListener('scroll', syncArrows, { passive: true })
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncArrows)
})
</script>
