/**
 * SafeProxy - 选项页面脚本
 * 完全原生 JavaScript 实现
 */

// DOM 元素
const profileList = document.getElementById('profileList');
const welcomePage = document.getElementById('welcomePage');
const configPage = document.getElementById('configPage');
const pageTitle = document.getElementById('pageTitle');

// 按钮
const addProfileBtn = document.getElementById('addProfileBtn');
const startBtn = document.getElementById('startBtn');
const saveBtn = document.getElementById('saveBtn');
const cancelBtn = document.getElementById('cancelBtn');
const deleteProfileBtn = document.getElementById('deleteProfileBtn');
const exportBtn = document.getElementById('exportBtn');
const importBtn = document.getElementById('importBtn');
const importFile = document.getElementById('importFile');
const addRuleBtn = document.getElementById('addRuleBtn');

// 表单元素
const profileName = document.getElementById('profileName');
const profileType = document.getElementById('profileType');
const profileDesc = document.getElementById('profileDesc');
const fixedConfig = document.getElementById('fixedConfig');
const autoConfig = document.getElementById('autoConfig');

// 代理配置表单
const singleScheme = document.getElementById('singleScheme');
const singleHost = document.getElementById('singleHost');
const singlePort = document.getElementById('singlePort');
const bypassList = document.getElementById('bypassList');

// 规则相关
const rulesList = document.getElementById('rulesList');
const rulesEmpty = document.getElementById('rulesEmpty');

// 弹窗
const ruleModal = document.getElementById('ruleModal');
const newProfileModal = document.getElementById('newProfileModal');
const confirmModal = document.getElementById('confirmModal');

// 规则弹窗元素
const ruleModalTitle = document.getElementById('ruleModalTitle');
const ruleConditionType = document.getElementById('ruleConditionType');
const rulePattern = document.getElementById('rulePattern');
const patternHint = document.getElementById('patternHint');
const ruleTargetProfile = document.getElementById('ruleTargetProfile');

// 状态
let currentConfig = null;
let editingProfileId = null;
let editingRuleIndex = -1;
let tempRules = [];
let confirmCallback = null;

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
  await loadConfig();
  setupEventListeners();
  renderProfileList();
});

/**
 * 加载配置
 */
async function loadConfig() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'getConfig' });
    if (response.success) {
      currentConfig = response.data;
    }
  } catch (error) {
    console.error('加载配置失败:', error);
    showToast('加载配置失败', 'error');
  }
}

/**
 * 设置事件监听
 */
function setupEventListeners() {
  // 导航按钮
  startBtn.addEventListener('click', () => showNewProfileModal());
  addProfileBtn.addEventListener('click', () => showNewProfileModal());
  
  // 配置类型切换
  profileType.addEventListener('change', onProfileTypeChange);
  
  // 保存/取消
  saveBtn.addEventListener('click', saveProfile);
  cancelBtn.addEventListener('click', showWelcomePage);
  deleteProfileBtn.addEventListener('click', confirmDeleteProfile);
  
  // 导入/导出
  exportBtn.addEventListener('click', exportConfig);
  importBtn.addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', importConfig);
  
  // 规则
  addRuleBtn.addEventListener('click', () => showRuleModal());
  document.getElementById('closeRuleModal').addEventListener('click', hideRuleModal);
  document.getElementById('cancelRuleBtn').addEventListener('click', hideRuleModal);
  document.getElementById('saveRuleBtn').addEventListener('click', saveRule);
  ruleConditionType.addEventListener('change', updatePatternHint);
  
  // 新建配置弹窗
  document.getElementById('closeNewProfileModal').addEventListener('click', hideNewProfileModal);
  document.querySelectorAll('.profile-type-card').forEach(card => {
    card.addEventListener('click', () => createNewProfile(card.dataset.type));
  });
  
  // 确认弹窗
  document.getElementById('cancelConfirm').addEventListener('click', hideConfirmModal);
  document.getElementById('confirmBtn').addEventListener('click', () => {
    if (confirmCallback) {
      confirmCallback();
      confirmCallback = null;
    }
    hideConfirmModal();
  });
  
  // 点击弹窗背景关闭
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', () => {
      hideRuleModal();
      hideNewProfileModal();
      hideConfirmModal();
    });
  });
}

/**
 * 渲染配置列表
 */
function renderProfileList() {
  if (!currentConfig || !currentConfig.profiles) return;
  
  const profiles = currentConfig.profiles;
  const activeId = currentConfig.activeProfile;
  
  profileList.innerHTML = '';
  
  // 按类型排序
  const typeOrder = { direct: 0, system: 1, fixed: 2, auto: 3 };
  const sortedIds = Object.keys(profiles).sort((a, b) => {
    return (typeOrder[profiles[a].type] || 4) - (typeOrder[profiles[b].type] || 4);
  });
  
  for (const id of sortedIds) {
    const profile = profiles[id];
    const li = document.createElement('li');
    li.className = `nav-item ${id === activeId ? 'active' : ''}`;
    li.dataset.profileId = id;
    
    const iconText = getTypeIcon(profile.type);
    const desc = profile.desc || getDefaultDesc(profile);
    
    li.innerHTML = `
      <div class="nav-item-icon ${profile.type}">${iconText}</div>
      <div class="nav-item-content">
        <div class="nav-item-name">${escapeHtml(profile.name)}</div>
        <div class="nav-item-desc">${escapeHtml(desc)}</div>
      </div>
    `;
    
    li.addEventListener('click', () => editProfile(id));
    profileList.appendChild(li);
  }
}

/**
 * 获取类型图标
 */
function getTypeIcon(type) {
  const icons = { direct: 'D', system: 'S', fixed: 'P', auto: 'A' };
  return icons[type] || '?';
}

/**
 * 获取默认描述
 */
function getDefaultDesc(profile) {
  switch (profile.type) {
    case 'direct': return '所有连接不经过代理';
    case 'system': return '使用操作系统代理设置';
    case 'fixed': return '使用指定代理服务器';
    case 'auto': return `根据规则自动切换 (${profile.rules?.length || 0} 条规则)`;
    default: return '';
  }
}

/**
 * 显示欢迎页
 */
function showWelcomePage() {
  welcomePage.style.display = 'flex';
  configPage.style.display = 'none';
  editingProfileId = null;
}

/**
 * 显示配置编辑页
 */
function showConfigPage() {
  welcomePage.style.display = 'none';
  configPage.style.display = 'block';
}

/**
 * 显示新建配置弹窗
 */
function showNewProfileModal() {
  newProfileModal.classList.add('show');
}

/**
 * 隐藏新建配置弹窗
 */
function hideNewProfileModal() {
  newProfileModal.classList.remove('show');
}

/**
 * 创建新配置
 */
function createNewProfile(type) {
  hideNewProfileModal();
  
  editingProfileId = null;
  tempRules = [];
  
  // 重置表单
  profileName.value = '';
  profileType.value = type;
  profileDesc.value = '';
  singleScheme.value = 'http';
  singleHost.value = '';
  singlePort.value = '';
  bypassList.value = '';
  
  onProfileTypeChange();
  
  pageTitle.textContent = '新建情景模式';
  deleteProfileBtn.style.display = 'none';
  
  showConfigPage();
}

/**
 * 编辑配置
 */
function editProfile(profileId) {
  const profile = currentConfig.profiles[profileId];
  if (!profile) return;
  
  if (profile.builtin) {
    // 内置配置不能编辑，但可以查看
    showToast('内置配置不能编辑', 'error');
    return;
  }
  
  editingProfileId = profileId;
  
  // 填充表单
  profileName.value = profile.name || '';
  profileType.value = profile.type || 'fixed';
  profileDesc.value = profile.desc || '';
  
  if (profile.type === 'fixed') {
    if (profile.singleProxy) {
      singleScheme.value = profile.singleProxy.scheme || 'http';
      singleHost.value = profile.singleProxy.host || '';
      singlePort.value = profile.singleProxy.port || '';
    }
    if (profile.bypassList) {
      bypassList.value = profile.bypassList.join('\n');
    }
  } else if (profile.type === 'auto') {
    tempRules = profile.rules ? [...profile.rules] : [];
    renderRulesList();
  }
  
  onProfileTypeChange();
  
  pageTitle.textContent = '编辑情景模式';
  deleteProfileBtn.style.display = 'inline-flex';
  
  showConfigPage();
}

/**
 * 配置类型切换
 */
function onProfileTypeChange() {
  const type = profileType.value;
  
  if (type === 'fixed') {
    fixedConfig.style.display = 'block';
    autoConfig.style.display = 'none';
  } else if (type === 'auto') {
    fixedConfig.style.display = 'none';
    autoConfig.style.display = 'block';
    renderRulesList();
  }
}

/**
 * 保存配置
 */
async function saveProfile() {
  const name = profileName.value.trim();
  if (!name) {
    showToast('请输入配置名称', 'error');
    profileName.focus();
    return;
  }
  
  const type = profileType.value;
  let profile;
  
  if (editingProfileId) {
    // 编辑现有配置
    profile = { ...currentConfig.profiles[editingProfileId] };
  } else {
    // 新建配置
    profile = {
      id: 'profile_' + Date.now(),
      type: type
    };
  }
  
  profile.name = name;
  profile.desc = profileDesc.value.trim();
  
  if (type === 'fixed') {
    const host = singleHost.value.trim();
    const port = parseInt(singlePort.value);
    
    if (!host) {
      showToast('请输入服务器地址', 'error');
      singleHost.focus();
      return;
    }
    
    if (!port || port < 1 || port > 65535) {
      showToast('请输入有效的端口号 (1-65535)', 'error');
      singlePort.focus();
      return;
    }
    
    profile.singleProxy = {
      scheme: singleScheme.value,
      host: host,
      port: port
    };
    
    // 旁路列表
    const bypass = bypassList.value.trim();
    if (bypass) {
      profile.bypassList = bypass.split('\n').map(s => s.trim()).filter(s => s);
    } else {
      profile.bypassList = [];
    }
    
    // 清除自动切换特有的字段
    delete profile.rules;
    
  } else if (type === 'auto') {
    profile.rules = tempRules;
    
    // 清除固定代理特有的字段
    delete profile.singleProxy;
    delete profile.bypassList;
  }
  
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'saveProfile',
      profile: profile
    });
    
    if (response.success) {
      // 更新本地配置
      if (!currentConfig.profiles) {
        currentConfig.profiles = {};
      }
      currentConfig.profiles[profile.id] = profile;
      
      renderProfileList();
      showToast('配置已保存', 'success');
      
      // 如果是新建配置，更新 editingProfileId
      if (!editingProfileId) {
        editingProfileId = profile.id;
        deleteProfileBtn.style.display = 'inline-flex';
        pageTitle.textContent = '编辑情景模式';
      }
    }
  } catch (error) {
    console.error('保存配置失败:', error);
    showToast('保存失败', 'error');
  }
}

/**
 * 确认删除配置
 */
function confirmDeleteProfile() {
  if (!editingProfileId) return;
  
  const profile = currentConfig.profiles[editingProfileId];
  showConfirm(
    '删除配置',
    `确定要删除 "${profile.name}" 吗？此操作不可恢复。`,
    deleteProfile
  );
}

/**
 * 删除配置
 */
async function deleteProfile() {
  if (!editingProfileId) return;
  
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'deleteProfile',
      profileId: editingProfileId
    });
    
    if (response.success) {
      delete currentConfig.profiles[editingProfileId];
      renderProfileList();
      showWelcomePage();
      showToast('配置已删除', 'success');
    }
  } catch (error) {
    console.error('删除配置失败:', error);
    showToast('删除失败', 'error');
  }
}

/**
 * 渲染规则列表
 */
function renderRulesList() {
  rulesList.innerHTML = '';
  
  if (tempRules.length === 0) {
    rulesEmpty.style.display = 'block';
    return;
  }
  
  rulesEmpty.style.display = 'none';
  
  tempRules.forEach((rule, index) => {
    const item = document.createElement('div');
    item.className = 'rule-item';
    
    const targetProfile = currentConfig.profiles[rule.profileId];
    const targetName = targetProfile ? targetProfile.name : '未知代理';
    
    const typeLabels = {
      hostWildcard: '域名通配符',
      urlWildcard: 'URL 通配符',
      hostRegex: '域名正则',
      urlRegex: 'URL 正则'
    };
    
    item.innerHTML = `
      <div class="rule-pattern">${escapeHtml(rule.pattern)}</div>
      <div class="rule-type">${typeLabels[rule.conditionType] || rule.conditionType}</div>
      <div class="rule-target">→ ${escapeHtml(targetName)}</div>
      <div class="rule-actions">
        <button class="rule-btn" data-index="${index}" data-action="edit">编辑</button>
        <button class="rule-btn delete" data-index="${index}" data-action="delete">删除</button>
      </div>
    `;
    
    rulesList.appendChild(item);
  });
  
  // 绑定按钮事件
  rulesList.querySelectorAll('.rule-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const index = parseInt(e.target.dataset.index);
      const action = e.target.dataset.action;
      
      if (action === 'edit') {
        showRuleModal(index);
      } else if (action === 'delete') {
        tempRules.splice(index, 1);
        renderRulesList();
      }
    });
  });
}

/**
 * 显示规则弹窗
 */
function showRuleModal(ruleIndex = -1) {
  editingRuleIndex = ruleIndex;
  
  // 填充代理选项
  ruleTargetProfile.innerHTML = '';
  for (const [id, profile] of Object.entries(currentConfig.profiles)) {
    if (profile.type === 'fixed') {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = profile.name;
      ruleTargetProfile.appendChild(option);
    }
  }
  
  if (ruleIndex >= 0 && tempRules[ruleIndex]) {
    // 编辑模式
    const rule = tempRules[ruleIndex];
    ruleModalTitle.textContent = '编辑规则';
    ruleConditionType.value = rule.conditionType || 'hostWildcard';
    rulePattern.value = rule.pattern || '';
    ruleTargetProfile.value = rule.profileId || '';
  } else {
    // 新建模式
    ruleModalTitle.textContent = '添加规则';
    ruleConditionType.value = 'hostWildcard';
    rulePattern.value = '';
    if (ruleTargetProfile.options.length > 0) {
      ruleTargetProfile.selectedIndex = 0;
    }
  }
  
  updatePatternHint();
  ruleModal.classList.add('show');
}

/**
 * 隐藏规则弹窗
 */
function hideRuleModal() {
  ruleModal.classList.remove('show');
  editingRuleIndex = -1;
}

/**
 * 更新模式提示
 */
function updatePatternHint() {
  const type = ruleConditionType.value;
  const hints = {
    hostWildcard: '使用 * 作为通配符，例如：*.google.com 匹配所有 google.com 子域名',
    urlWildcard: '使用 * 作为通配符，例如：https://*.github.com/*',
    hostRegex: '使用 JavaScript 正则表达式，例如：.*\\.google\\.com$',
    urlRegex: '使用 JavaScript 正则表达式匹配完整 URL'
  };
  patternHint.textContent = hints[type] || '';
}

/**
 * 保存规则
 */
function saveRule() {
  const pattern = rulePattern.value.trim();
  if (!pattern) {
    showToast('请输入匹配模式', 'error');
    rulePattern.focus();
    return;
  }
  
  const profileId = ruleTargetProfile.value;
  if (!profileId) {
    showToast('请选择代理配置', 'error');
    return;
  }
  
  const rule = {
    conditionType: ruleConditionType.value,
    pattern: pattern,
    profileId: profileId
  };
  
  if (editingRuleIndex >= 0) {
    tempRules[editingRuleIndex] = rule;
  } else {
    tempRules.push(rule);
  }
  
  renderRulesList();
  hideRuleModal();
}

/**
 * 导出配置
 */
async function exportConfig() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'exportConfig' });
    if (response.success && response.data) {
      const dataStr = JSON.stringify(response.data, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = `safeproxy-config-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      
      URL.revokeObjectURL(url);
      showToast('配置已导出', 'success');
    }
  } catch (error) {
    console.error('导出配置失败:', error);
    showToast('导出失败', 'error');
  }
}

/**
 * 导入配置
 */
async function importConfig(e) {
  const file = e.target.files[0];
  if (!file) return;
  
  try {
    const text = await file.text();
    const profiles = JSON.parse(text);
    
    showConfirm(
      '导入配置',
      '导入配置将覆盖现有配置，确定要继续吗？',
      async () => {
        try {
          const response = await chrome.runtime.sendMessage({
            action: 'importConfig',
            profiles: profiles
          });
          
          if (response.success) {
            await loadConfig();
            renderProfileList();
            showToast('配置已导入', 'success');
          } else {
            showToast(response.error || '导入失败', 'error');
          }
        } catch (error) {
          console.error('导入配置失败:', error);
          showToast('导入失败', 'error');
        }
      }
    );
  } catch (error) {
    showToast('配置文件格式错误', 'error');
  }
  
  // 重置文件输入
  e.target.value = '';
}

/**
 * 显示确认弹窗
 */
function showConfirm(title, message, callback) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = message;
  confirmCallback = callback;
  confirmModal.classList.add('show');
}

/**
 * 隐藏确认弹窗
 */
function hideConfirmModal() {
  confirmModal.classList.remove('show');
  confirmCallback = null;
}

/**
 * 显示 Toast
 */
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  
  setTimeout(() => {
    toast.remove();
  }, 3000);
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
