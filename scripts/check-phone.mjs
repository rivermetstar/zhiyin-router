// Synthetic packet tests + local adapter capability. No device scan or account access.
import { windowsHost } from '../server/phone-host.ts'
const bridge = windowsHost()
if (!bridge.supported) console.log('当前系统没有 Windows 蓝牙组件，网页分享和示例仍可使用。')
else {
  try {
    const ready = await bridge.check()
    console.log('多闪接收器编译、界面线程与虚拟通知测试通过。低功耗蓝牙' + (ready ? '可用' : '未就绪') + '，未连接任何手机。')
  } finally { await bridge.stop() }
}
