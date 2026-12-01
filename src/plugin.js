// Vela Translate 凭据发送插件（AstroBox API Level 4，JS）。
//
// 界面：页面只放状态文字和一个按钮（Element 枚举在 JS 里是大写：'DIV'/'P'/
// 'BUTTON'，小写的 'div' 会在构造时直接抛错导致宿主闪退——1.0.0 的教训）。
// 输入凭据用宿主对话框：dialog.show-dialog (dialog-type INPUT)。
// 注意：INPUT + SYSTEM 在当前 AstroBox 版本里是未实现的组合，宿主会直接返回
// 默认空结果（日志：`dialog::show_dialog receive an unimplemented combination,
// type=DialogType::Input style=DialogStyle::System`）——所以用 WEBSITE 样式。
// 返回 {clickedBtnId, inputResult}。
// 通道：Interconnect —— send-qaic-message(device-addr, pkg-name, data)，
// data 为 JSON 字符串；手表端 Vela Translate 用 system.interconnect 的
// onmessage 接收并保存。不发回执、不等回执：发送成功只显示“同步成功”，
// 是否保存成功请在手表设置页看令牌状态。
// 教程按钮用 dialog 接口的 open-url 打开博客上的获取教程；
// open-url 若在当前 AstroBox 版本未实现，退回用 ALERT 对话框显示链接。
// 凭据只留在内存里，不写文件、不持久化。
import { getConnectedDeviceList } from 'astrobox:psys-host-v4/device';
import { sendQaicMessage } from 'astrobox:psys-host-v4/interconnect';
import { showDialog, openUrl } from 'astrobox:psys-host-v4/dialog';
import { render, renderToTextCard, Element } from 'astrobox:psys-host-v4/ui';

const PKG = 'com.kaoyu666.translate';
const TUTORIAL_URL = 'https://kaoyu666.com/post/%E8%8E%B7%E5%8F%96%E7%99%BE%E5%BA%A6%E7%BF%BB%E8%AF%91api%E7%9A%84appid%E5%92%8C%E5%AF%86%E9%92%A5%E6%95%99%E7%A8%8B';

const state = {
  status: '正在连接手表…',
  deviceName: '',
  deviceAddr: '',
  elementId: '',
};

function setStatus(text) {
  state.status = text;
  renderUI();
}

function renderUI() {
  if (!state.elementId) return;
  const root = new Element('DIV', null).flex().flexDirection('COLUMN').padding(16);
  const title = new Element('P', 'Vela Translate 凭据发送');
  const device = new Element('P', state.deviceName ? ('手表：' + state.deviceName) : '手表：未连接');
  const status = new Element('P', state.status);
  const pushButton = new Element('BUTTON', '填写凭据并发送')
    .padding(10)
    .radius(10)
    .bg('#1E88E5')
    .textColor('#FFFFFF')
    .on('CLICK', 'push-btn');
  const tutorialButton = new Element('BUTTON', '获取 APPID 和密钥教程')
    .padding(10)
    .radius(10)
    .on('CLICK', 'tutorial-btn');
  const hint = new Element('P', '点按钮后输入 APPID 和密钥，凭据只发往手表，不保存在手机上。');
  // 注意：child() 返回的是被加进去的子元素，不是父元素，所以不能链式
  // root.child(a).child(b) —— 那会把 b 嵌进 a 里，页面上只剩标题。
  // 必须逐个调 root.child(...)。
  root.child(title);
  root.child(device);
  root.child(status);
  root.child(pushButton);
  root.child(tutorialButton);
  root.child(hint);
  try {
    render(state.elementId, root);
  } catch (e) {
    console.log('render error', String(e));
  }
}

function refreshDevices() {
  let devices = [];
  try {
    devices = getConnectedDeviceList() || [];
  } catch (e) {
    devices = [];
  }
  if (devices.length > 0) {
    state.deviceAddr = devices[0].addr || '';
    state.deviceName = devices[0].name || devices[0].addr || '';
    return true;
  }
  state.deviceAddr = '';
  state.deviceName = '';
  return false;
}

// 打开获取教程：优先用 open-url 跳到博客文章；若宿主未实现，
// 退回用对话框把链接显示出来（用户可手动复制），再不行就写进状态栏。
function openTutorial() {
  try {
    openUrl(TUTORIAL_URL);
    return;
  } catch (e) {
    console.log('open-url failed', String(e));
  }
  try {
    showDialog('ALERT', 'WEBSITE', {
      title: '获取 APPID 和密钥教程',
      content: TUTORIAL_URL,
      buttons: [{ id: 'ok', primary: true, content: '确定' }],
    });
  } catch (e) {
    console.log('tutorial dialog failed', String(e));
    setStatus('教程链接：' + TUTORIAL_URL);
  }
}

// 用系统原生输入对话框依次问 APPID 和密钥，再发送
function runCredentialFlow() {
  try {
    const appidRes = showDialog('INPUT', 'WEBSITE', {
      title: '百度翻译 APPID',
      content: '请输入百度翻译 APPID',
      buttons: [
        { id: 'cancel', primary: false, content: '取消' },
        { id: 'ok', primary: true, content: '确定' },
      ],
    });
    console.log('dialog appid result btn=', appidRes ? appidRes.clickedBtnId : null, 'hasInput=', !!(appidRes && appidRes.inputResult));
    if (!appidRes || appidRes.clickedBtnId !== 'ok') {
      setStatus('已取消');
      return;
    }
    const appid = String(appidRes.inputResult || '').trim();
    if (!appid) {
      setStatus('APPID 为空，请重新填写');
      return;
    }
    const keyRes = showDialog('INPUT', 'WEBSITE', {
      title: '百度翻译密钥',
      content: '请输入百度翻译密钥',
      buttons: [
        { id: 'cancel', primary: false, content: '取消' },
        { id: 'ok', primary: true, content: '确定' },
      ],
    });
    console.log('dialog key result btn=', keyRes ? keyRes.clickedBtnId : null, 'hasInput=', !!(keyRes && keyRes.inputResult));
    if (!keyRes || keyRes.clickedBtnId !== 'ok') {
      setStatus('已取消');
      return;
    }
    const key = String(keyRes.inputResult || '').trim();
    if (!key) {
      setStatus('密钥为空，请重新填写');
      return;
    }
    doPush(appid, key);
  } catch (e) {
    console.log('credential flow error', String(e));
    setStatus('输入失败：' + String(e));
  }
}

function doPush(appid, key) {
  if (!refreshDevices()) {
    setStatus('未连接手表，请先在 AstroBox 里连接手表');
    return;
  }
  const data = JSON.stringify({
    type: 'baidu-credentials',
    appid: appid,
    key: key,
  });
  setStatus('正在发送…');
  try {
    sendQaicMessage(state.deviceAddr, PKG, data);
  } catch (e) {
    setStatus('发送失败：' + String(e) + '（请确认手表已连接，且 Vela Translate 已安装并打开过一次）');
    return;
  }
  setStatus('同步成功');
}

export const lifecycle = {
  async onLoad() {
    try {
      console.log('vela-translate-credentials loaded');
      if (refreshDevices()) {
        setStatus('已连接 ' + state.deviceName + '，点按钮填写凭据并发送');
      } else {
        setStatus('未连接手表，请先在 AstroBox 里连接手表');
      }
    } catch (e) {
      console.log('onLoad error', String(e));
    }
  },
};

export const event = {
  async onEvent(eventType, eventPayload) {
    console.log('event:', eventType, eventPayload);
    if (eventType === 'device-action') {
      // 手表连接/断开是实时事件：onLoad 时手表可能还没连上，靠这个事件更新。
      let d = null;
      try {
        d = JSON.parse(eventPayload);
      } catch (e) {
        return '';
      }
      if (d && d.action === 'connected' && d.addr) {
        state.deviceAddr = d.addr;
        state.deviceName = String(d.name || d.addr).trim();
        setStatus('已连接 ' + state.deviceName + '，点按钮填写凭据并发送');
      } else if (d && d.action === 'disconnected' && d.addr && d.addr === state.deviceAddr) {
        state.deviceAddr = '';
        state.deviceName = '';
        setStatus('未连接手表，请先在 AstroBox 里连接手表');
      }
    }
    return '';
  },

  async onUiEvent(eventId, uiEvent, eventPayload) {
    console.log('ui event:', eventId, uiEvent, eventPayload);
    if (eventId === 'push-btn' && uiEvent === 'CLICK') {
      runCredentialFlow();
    } else if (eventId === 'tutorial-btn' && uiEvent === 'CLICK') {
      openTutorial();
    }
    return '';
  },

  async onUiRender(elementId) {
    state.elementId = elementId;
    // 每次打开页面都重新查一次连接状态（onLoad 时手表可能还没连上）。
    if (refreshDevices()) {
      setStatus('已连接 ' + state.deviceName + '，点按钮填写凭据并发送');
    } else {
      setStatus('未连接手表，请先在 AstroBox 里连接手表');
    }
  },

  async onCardRender(cardId) {
    renderToTextCard(cardId, state.status);
  },
};
