/**
 * SafeProxy - 弹出菜单脚本
 * 完全原生 JavaScript 实现
 */

// DOM 元素
const profileList = document.getElementById('profileList');
const currentStatus = document.getElementById('currentStatus');
const openOptionsBtn = document.getElementById('openOptions');
const addCurrentSiteBtn = document.getElementById('addCurrentSite');
const addRuleModal = document.getElementById('addRuleModal');
const cancelAddRuleBtn = document.getElementById('cancelAddRule');
const confirmAddRuleBtn = document.getElementById('confirmAddRule');
const rulePatternType = document.getElementById('rulePatternType');
const rulePattern = document.getElementById('rulePattern');
const ruleProfile = document.getElementById('ruleProfile');
const currentSiteText = document.getElementById('currentSiteText');

// 当前状态
let currentConfig = null;
let currentTab = null;

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
  await loadConfig();
  await getCurrentTab();
  setupEventListeners();
});

/**
 * 加载配置
 */
async function loadConfig() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'getConfig' });
    if (response.success) {
      currentConfig = response.data;
      renderProfileList();
      updateStatus();
    }
  } catch (error) {
    console.error('加载配置失败:', error);
    showError('加载配置失败');
  }
}

/**
 * 获取当前标签页
 */
async function getCurrentTab() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    currentTab = tabs[0];
  } catch (error) {
    console.error('获取当前标签页失败:', error);
  }
}

/**
 * 设置事件监听
 */
function setupEventListeners() {
  // 打开选项页
  openOptionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
    window.close();
  });

  // 添加当前站点规则
  addCurrentSiteBtn.addEventListener('click', showAddRuleModal);

  // 取消添加规则
  cancelAddRuleBtn.addEventListener('click', hideAddRuleModal);

  // 确认添加规则
  confirmAddRuleBtn.addEventListener('click', addRule);

  // 点击模态框背景关闭
  addRuleModal.addEventListener('click', (e) => {
    if (e.target === addRuleModal) {
      hideAddRuleModal();
    }
  });

  // 模式类型改变时更新模式输入
  rulePatternType.addEventListener('change', updatePatternInput);
}

/**
 * 渲染模式列表
 */
function renderProfileList() {
  if (!currentConfig || !currentConfig.profiles) {
    profileList.innerHTML = '<div class="empty-state">暂无配置</div>';
    return;
  }

  const profiles = currentConfig.profiles;
  const activeProfileId = currentConfig.activeProfile;

  profileList.innerHTML = '';

  // 按类型排序：直接连接、系统代理、固定代理、自动切换
  const sortedIds = Object.keys(profiles).sort((a, b) => {
    const typeOrder = { direct: 0, system: 1, fixed: 2, auto: 3 };
    return (typeOrder[profiles[a].type] || 4) - (typeOrder[profiles[b].type] || 4);
  });

  for (const profileId of sortedIds) {
    const profile = profiles[profileId];
    const isActive = profileId === activeProfileId;
    const item = createProfileItem(profileId, profile, isActive);
    profileList.appendChild(item);
  }
}

/**
 * 创建模式项
 */
function createProfileItem(profileId, profile, isActive) {
  const item = document.createElement('div');
  item.className = `profile-item ${isActive ? 'active' : ''}`;
  item.dataset.profileId = profileId;

  const iconClass = profile.type;
  const iconText = getTypeIcon(profile.type);
  const desc = getProfileDescription(profile);

  item.innerHTML = `
    <div class="profile-icon ${iconClass}">${iconText}</div>
    <div class="profile-info">
      <div class="profile-name">${escapeHtml(profile.name)}</div>
      <div class="profile-desc">${escapeHtml(desc)}</div>
    </div>
    <div class="profile-check">✓</div>
  `;

  item.addEventListener('click', () => switchProfile(profileId));

  return item;
}

/**
 * 获取类型图标
 */
function getTypeIcon(type) {
  const icons = {
    direct: 'D',
    system: 'S',
    fixed: 'P',
    auto: 'A'
  };
  return icons[type] || '?';
}

/**
 * 获取模式描述
 */
function getProfileDescription(profile) {
  if (profile.desc) {
    return profile.desc;
  }

  switch (profile.type) {
    case 'direct':
      return '所有连接不经过代理';
    case 'system':
      return '使用操作系统代理设置';
    case 'fixed':
      if (profile.singleProxy) {
        return `${profile.singleProxy.scheme}://${profile.singleProxy.host}:${profile.singleProxy.port}`;
      }
      if (profile.http) {
        return `HTTP ${profile.http.host}:${profile.http.port}`;
      }
      return '固定代理服务器';
    case 'auto':
      const ruleCount = profile.rules ? profile.rules.length : 0;
      return `根据规则自动切换 (${ruleCount} 条规则)`;
    default:
      return '未知类型';
  }
}

/**
 * 切换模式
 */
async function switchProfile(profileId) {
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'setActiveProfile',
      profileId: profileId
    });

    if (response.success) {
      currentConfig.activeProfile = profileId;
      renderProfileList();
      updateStatus();
      
      // 短暂显示后关闭弹窗
      setTimeout(() => {
        window.close();
      }, 300);
    }
  } catch (error) {
    console.error('切换模式失败:', error);
    showError('切换失败');
  }
}

/**
 * 更新状态显示
 */
function updateStatus() {
  if (!currentConfig) return;

  const activeProfile = currentConfig.profiles[currentConfig.activeProfile];
  if (activeProfile) {
    const statusText = currentStatus.querySelector('.status-text');
    statusText.textContent = activeProfile.name;

    // 更新状态点颜色
    const statusDot = currentStatus.querySelector('.status-dot');
    statusDot.style.background = getProfileColor(activeProfile.type);
  }
}

/**
 * 获取模式颜色
 */
function getProfileColor(type) {
  const colors = {
    direct: '#4CAF50',
    system: '#2196F3',
    fixed: '#FF9800',
    auto: '#9C27B0'
  };
  return colors[type] || '#666';
}

/**
 * 显示添加规则弹窗
 */
async function showAddRuleModal() {
  if (!currentTab || !currentTab.url) {
    showError('无法获取当前页面信息');
    return;
  }

  // 排除特殊页面
  if (currentTab.url.startsWith('chrome://') || 
      currentTab.url.startsWith('chrome-extension://') ||
      currentTab.url.startsWith('edge://') ||
      currentTab.url.startsWith('about:')) {
    showError('无法为此类页面添加规则');
    return;
  }

  try {
    const url = new URL(currentTab.url);
    const hostname = url.hostname;

    currentSiteText.textContent = currentTab.url;
    rulePattern.value = `*.${hostname}`;

    // 填充代理选项
    ruleProfile.innerHTML = '';
    const profiles = currentConfig.profiles;
    
    for (const [id, profile] of Object.entries(profiles)) {
      if (profile.type === 'fixed') {
        const option = document.createElement('option');
        option.value = id;
        option.textContent = profile.name;
        ruleProfile.appendChild(option);
      }
    }

    // 如果没有可用的固定代理
    if (ruleProfile.options.length === 0) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = '请先创建代理配置';
      ruleProfile.appendChild(option);
      confirmAddRuleBtn.disabled = true;
    } else {
      confirmAddRuleBtn.disabled = false;
    }

    addRuleModal.classList.add('show');
  } catch (error) {
    console.error('解析 URL 失败:', error);
    showError('页面 URL 无效');
  }
}

/**
 * 隐藏添加规则弹窗
 */
function hideAddRuleModal() {
  addRuleModal.classList.remove('show');
}

/**
 * 更新模式输入
 */
function updatePatternInput() {
  if (!currentTab || !currentTab.url) return;

  const type = rulePatternType.value;
  const url = new URL(currentTab.url);

  if (type === 'hostWildcard') {
    rulePattern.value = `*.${url.hostname}`;
  } else if (type === 'urlWildcard') {
    rulePattern.value = `${url.origin}/*`;
  }
}

/**
 * 添加规则
 */
async function addRule() {
  const pattern = rulePattern.value.trim();
  const profileId = ruleProfile.value;
  const conditionType = rulePatternType.value;

  if (!pattern) {
    showError('请输入匹配模式');
    return;
  }

  if (!profileId) {
    showError('请选择代理配置');
    return;
  }

  try {
    // 获取自动切换配置，如果不存在则创建
    let autoProfile = currentConfig.profiles['auto_switch'];
    
    if (!autoProfile) {
      autoProfile = {
        id: 'auto_switch',
        type: 'auto',
        name: '自动切换',
        desc: '根据规则自动选择代理',
        rules: []
      };
    }

    // 添加新规则
    autoProfile.rules.unshift({
      pattern: pattern,
      conditionType: conditionType,
      profileId: profileId
    });

    // 保存配置
    await chrome.runtime.sendMessage({
      action: 'saveProfile',
      profile: autoProfile
    });

    // 如果当前是直接连接或系统代理，切换到自动切换
    if (currentConfig.activeProfile === 'direct' || currentConfig.activeProfile === 'system') {
      await chrome.runtime.sendMessage({
        action: 'setActiveProfile',
        profileId: 'auto_switch'
      });
    }

    hideAddRuleModal();
    await loadConfig();
    
    // 显示成功提示
    showToast('规则已添加');
  } catch (error) {
    console.error('添加规则失败:', error);
    showError('添加失败');
  }
}

/**
 * 显示错误
 */
function showError(message) {
  // 简单的错误提示
  const toast = document.createElement('div');
  toast.style.cssText = `
    position: fixed;
    bottom: 16px;
    left: 50%;
    transform: translateX(-50%);
    background: #f44336;
    color: #fff;
    padding: 8px 16px;
    border-radius: 4px;
    font-size: 13px;
    z-index: 2000;
    animation: fadeIn 0.2s;
  `;
  toast.textContent = message;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 2000);
}

/**
 * 显示成功提示
 */
function showToast(message) {
  const toast = document.createElement('div');
  toast.style.cssText = `
    position: fixed;
    bottom: 16px;
    left: 50%;
    transform: translateX(-50%);
    background: #4CAF50;
    color: #fff;
    padding: 8px 16px;
    border-radius: 4px;
    font-size: 13px;
    z-index: 2000;
  `;
  toast.textContent = message;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 2000);
}

/**
 * HTML 转义
 */
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
