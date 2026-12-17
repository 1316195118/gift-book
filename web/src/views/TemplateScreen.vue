<template>
  <div v-if="pwaAppMode" id="template-screen" class="pwa-template pwa-template-screen">
    <header class="pwa-flow-bar">
      <button type="button" class="pwa-flow-back" aria-label="返回首页" @click="showHome">
        <span aria-hidden="true"></span>
        返回
      </button>
      <div class="pwa-flow-heading">
        <b>新建账簿</b>
        <small>选择场景</small>
      </div>
      <div class="pwa-flow-progress" aria-label="第 1 步，共 2 步">
        <span class="is-active"></span>
        <span></span>
      </div>
    </header>

    <main class="pwa-template-main">
      <div class="pwa-flow-intro">
        <h1 id="tpl-title">这本账簿用于什么场合？</h1>
        <p id="tpl-sub">场景会带入合适的名称、语气与封面，下一步仍可修改。</p>
      </div>

      <div id="template-grid" class="tpl-grid">
        <div
          v-for="template in templates"
          :key="template.key"
          class="tpl-card"
          :data-tpl="template.key"
          role="button"
          tabindex="0"
          :aria-label="`使用${template.name}模板`"
          @click="select(template.key)"
          @keydown.enter.prevent="select(template.key)"
          @keydown.space.prevent="select(template.key)"
        >
          <div class="tpl-cover" v-html="coverFor(template.key)" aria-hidden="true"></div>
          <div class="tpl-body">
            <span class="tpl-tag">{{ template.sub }}</span>
            <h3>{{ template.name }}</h3>
            <p>{{ template.desc }}</p>
          </div>
          <span class="pwa-template-select" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="m9 6 6 6-6 6" />
            </svg>
          </span>
        </div>
      </div>
    </main>
  </div>

  <div v-else id="template-screen" class="home-screen-wrap">
    <div class="home-inner">
      <div class="browser-flow-topbar">
        <button type="button" class="back-link" @click="showHome">← 返回首页</button>
        <div class="browser-flow-progress" aria-label="新建账簿第 1 步，共 2 步">
          <span class="is-active"><b>01</b>选择场景</span>
          <i aria-hidden="true"></i>
          <span><b>02</b>填写资料</span>
        </div>
      </div>
      <div class="home-hero">
        <div class="hero-copy">
          <span class="home-eyebrow"><i aria-hidden="true"></i>先选场景，再调整细节</span>
          <h1 id="tpl-title">选择模板</h1>
          <div class="sub" id="tpl-sub">选一个最接近的场景，名称与封面会自动带出，之后仍可随时修改。</div>
        </div>
      </div>
      <div id="template-grid" class="tpl-grid">
        <div
          v-for="template in templates"
          :key="template.key"
          class="tpl-card"
          :data-tpl="template.key"
          role="button"
          tabindex="0"
          :aria-label="`使用${template.name}模板`"
          @click="select(template.key)"
          @keydown.enter.prevent="select(template.key)"
          @keydown.space.prevent="select(template.key)"
        >
          <div class="tpl-cover" v-html="coverFor(template.key)" aria-hidden="true"></div>
          <div class="tpl-body">
            <div class="tpl-tag">{{ template.sub }}</div>
            <h3>{{ template.name }}</h3>
            <p>{{ template.desc }}</p>
            <div class="use">使用此模板 <span aria-hidden="true">→</span></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// 封面样式只服务模板页、建账页与打印导出，随这些页面按需加载，不占首页首屏。
import '../styles/cover.css'
import { computed } from 'vue'
import { state as st } from '../store.js'
import { templatesFor, themeForCategory } from '../lib/content.js'
import { renderCoverMarkup } from '../lib/cover.js'
import { showHome, showSetup } from '../bootstrap.js'
import { isPwaAppMode } from '../lib/install.js'

const pwaAppMode = isPwaAppMode()
const templates = computed(() => templatesFor(st.homeCategory))

// 为模板分类选择对应的封面资源。
const coverFor = (key) =>
  renderCoverMarkup(
    { theme: themeForCategory(st.homeCategory), template: key },
    true,
    st.homeCategory,
  )

// 保存所选模板并进入新账簿设置页。
function select(key) {
  showSetup({ template: key })
}
</script>
