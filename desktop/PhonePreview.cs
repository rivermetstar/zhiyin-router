// Optional, interactive Windows companion. Compile with the installed .NET
// Framework compiler and WinRT metadata. No install, pairing or network server.
// ANCS: https://developer.apple.com/library/archive/documentation/CoreBluetooth/Reference/AppleNotificationCenterServiceSpecification/
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Forms = System.Windows.Forms;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.GenericAttributeProfile;
using Windows.Devices.Enumeration;
using Windows.Storage.Streams;
using Windows.Foundation;

// The inbox .NET Framework compiler sees the OS WinMD files separately.
// Adapt their async operations without requiring an installed Windows SDK.
internal static class WindowsOperations {
    internal static Task<T> ToTask<T>(this IAsyncOperation<T> operation) {
        var source = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        operation.Completed = (op, status) => {
            try {
                if (status == AsyncStatus.Completed) source.TrySetResult(op.GetResults());
                else if (status == AsyncStatus.Canceled) source.TrySetCanceled();
                else source.TrySetException(new InvalidOperationException());
            } catch (Exception e) { source.TrySetException(e); }
        };
        return source.Task;
    }
}

internal sealed class PhonePreview {
    internal const string Bundle = "my.maya.iphone";
    static readonly Guid ServiceId = new Guid("7905F431-B5CE-4E99-A40F-4B1E122D00D0");
    static readonly Guid SourceId = new Guid("9FBF120D-6301-42D9-8C58-25E699A21DBD");
    static readonly Guid DataId = new Guid("22EAC6E9-24D6-4BB5-BE44-B36ACE7C7BFB");
    static readonly Guid PointId = new Guid("69D1D8F3-45E1-49A8-9821-9BBDFDAAD9D9");
    static readonly Regex Private = new Regex(@"[0-9０-９](?:[ \-]?[0-9０-９]){3,}|验证码|密码|口令|认证码|校验码|安全码|动态码|登录|银行|付款|转账|红包|身份证|住址|病历|password|passcode|sign.in|verification|otp|token|secret|pin\b|2fa|one.time|https?://\S*[?&]\S*=", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    static void Emit(object value) {
        lock (Json) { Console.WriteLine(Json.Serialize(value)); Console.Out.Flush(); }
    }

    // Only NEW notifications are eligible. No history, updated or removed
    // notifications, no calls, missed calls, voicemail or system schedules.
    static bool NewEvent(byte[] bytes) {
        // Other, Social and Entertainment. Only read an app identifier first.
        return bytes.Length == 8 && bytes[0] == 0 && (bytes[1] & 4) == 0 && (bytes[2] == 0 || bytes[2] == 4 || bytes[2] == 11);
    }
    static string Clean(string raw, int limit) {
        string value = Regex.Replace(raw ?? "", @"[\p{Cc}\p{Cf}]+", " ").Trim();
        if (value.Length <= limit) return value;
        if (char.IsHighSurrogate(value[limit - 1])) limit--;
        return value.Substring(0, limit);
    }
    // Never pass authentication codes or credential-like text to the renderer.
    static string[] Card(string title, string body) {
        if (Private.IsMatch(title + " " + body)) return new [] { "多闪", "敏感通知，内容已隐藏" };
        if (String.IsNullOrWhiteSpace(body) || Regex.IsMatch(body, @"^(通知|新消息|你收到了一条新消息|你有一条新消息|Notification|New message)$", RegexOptions.IgnoreCase))
            return new [] { "多闪", "通知没有可用预览" };
        return new [] { Clean(title, 30), Clean(body, 120) };
    }
    // ANCS fragments may split the header, UTF-8 data or a length field.
    internal sealed class Reply {
        readonly uint uid;
        readonly byte[] attributes;
        readonly List<byte> buffer = new List<byte>();
        internal readonly TaskCompletionSource<string[]> Complete = new TaskCompletionSource<string[]>(TaskCreationOptions.RunContinuationsAsynchronously);
        internal Reply(uint number, bool preview) {
            uid = number;
            attributes = preview ? new byte[] { 1, 3 } : new byte[] { 0 };
        }
        internal void Feed(byte[] chunk) {
            if (Complete.Task.IsCompleted) return;
            if (buffer.Count + chunk.Length > 1024) { Complete.TrySetCanceled(); return; }
            buffer.AddRange(chunk);
            if (buffer.Count < 5) return;
            byte[] data = buffer.ToArray();
            if (data[0] != 0 || BitConverter.ToUInt32(data, 1) != uid) { Complete.TrySetCanceled(); return; }
            int offset = 5;
            var values = new List<string>();
            foreach (byte expected in attributes) {
                if (offset + 3 > data.Length) return;
                int length = BitConverter.ToUInt16(data, offset + 1);
                int max = expected == 1 ? 80 : expected == 3 ? 420 : 256;
                if (data[offset] != expected || length > max) { Complete.TrySetCanceled(); return; }
                offset += 3;
                if (offset + length > data.Length) return;
                values.Add(Encoding.UTF8.GetString(data, offset, length));
                offset += length;
            }
            if (offset != data.Length) Complete.TrySetCanceled();
            else Complete.TrySetResult(values.ToArray());
        }
    }

    static byte[] ReadBytes(IBuffer data) {
        if (data.Length > 1024) return new byte[0];
        var bytes = new byte[data.Length];
        using (var reader = DataReader.FromBuffer(data)) { reader.ReadBytes(bytes); }
        return bytes;
    }
    readonly object gate = new object();
    readonly Queue<uint> pending = new Queue<uint>();
    readonly HashSet<uint> active = new HashSet<uint>();
    readonly SemaphoreSlim wake = new SemaphoreSlim(0);
    readonly TaskCompletionSource<bool> disconnected = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
    Reply current;
    bool stopped;

    void OnEvent(GattCharacteristic unused, GattValueChangedEventArgs args) {
        byte[] bytes = ReadBytes(args.CharacteristicValue);
        lock (gate) {
            if (stopped || bytes.Length != 8) return;
            uint uid = BitConverter.ToUInt32(bytes, 4);
            if (bytes[0] == 2) { active.Remove(uid); return; }
            if (!NewEvent(bytes) || pending.Count >= 12 || !active.Add(uid)) return;
            pending.Enqueue(uid);
            wake.Release();
        }
    }
    void OnFragment(GattCharacteristic unused, GattValueChangedEventArgs args) {
        lock (gate) { if (!stopped && current != null) current.Feed(ReadBytes(args.CharacteristicValue)); }
    }
    void OnConnection(BluetoothLEDevice device, object unused) {
        if (device.ConnectionStatus == BluetoothConnectionStatus.Disconnected) disconnected.TrySetResult(true);
    }

    static async Task<GattCharacteristic> Characteristic(GattDeviceService service, Guid id) {
        var result = await service.GetCharacteristicsForUuidAsync(id, BluetoothCacheMode.Uncached).ToTask();
        if (result.Status != GattCommunicationStatus.Success || result.Characteristics.Count != 1) throw new InvalidOperationException();
        return result.Characteristics[0];
    }
    static async Task Subscribe(GattCharacteristic c) {
        var status = await c.WriteClientCharacteristicConfigurationDescriptorAsync(GattClientCharacteristicConfigurationDescriptorValue.Notify).ToTask();
        if (status != GattCommunicationStatus.Success) throw new InvalidOperationException();
    }

    async Task<string[]> Query(GattCharacteristic point, uint uid, bool preview) {
        Reply reply = new Reply(uid, preview);
        lock (gate) { current = reply; }
        try {
            // Only GetNotificationAttributes (command 0). No app launch,
            // reply, positive/negative action, removal or call control.
            using (var writer = new DataWriter()) {
                writer.ByteOrder = ByteOrder.LittleEndian;
                writer.WriteByte(0);
                writer.WriteUInt32(uid);
                if (preview) { writer.WriteByte(1); writer.WriteUInt16(80); writer.WriteByte(3); writer.WriteUInt16(420); }
                else writer.WriteByte(0);
                var result = await point.WriteValueAsync(writer.DetachBuffer(), GattWriteOption.WriteWithResponse).ToTask();
                if (result != GattCommunicationStatus.Success) throw new InvalidOperationException();
            }
            if (await Task.WhenAny(reply.Complete.Task, Task.Delay(4800)) != reply.Complete.Task) throw new TimeoutException();
            return await reply.Complete.Task;
        } finally { lock (gate) { current = null; } }
    }

    static async Task<string[]> ForDuoshan(Func<bool,Task<string[]>> query, Func<bool> eligible) {
        if (!eligible()) return null;
        string[] source = await query(false);
        if (source.Length != 1 || source[0] != Bundle || !eligible()) return null;
        string[] texts = await query(true);
        return eligible() ? Card(texts[0], texts[1]) : null;
    }
    async Task Receive(GattCharacteristic point) {
        while (true) {
            await wake.WaitAsync();
            uint uid;
            lock (gate) {
                if (stopped) return;
                uid = pending.Dequeue();
            }
            try {
                string[] card = await ForDuoshan(preview => Query(point, uid, preview), () => {
                    lock (gate) return !stopped && active.Contains(uid);
                });
                if (card != null) Emit(new { kind = "duoshan", title = card[0], text = card[1] });
            } finally { lock (gate) { active.Remove(uid); } }
        }
    }
    static async Task<DeviceInformation[]> Paired() {
        var selector = BluetoothLEDevice.GetDeviceSelectorFromPairingState(true);
        var devices = await DeviceInformation.FindAllAsync(selector).ToTask();
        return devices.Where(d => d.Pairing.IsPaired && !String.IsNullOrWhiteSpace(d.Name)).Take(64).ToArray();
    }
    // Windows may request consent from this thread. Fail closed if the
    // continuation after device enumeration ever loses the UI dispatcher.
    static void RequireUiThread() {
        if (!Forms.Application.MessageLoop ||
            Thread.CurrentThread.GetApartmentState() != ApartmentState.STA ||
            !(SynchronizationContext.Current is Forms.WindowsFormsSynchronizationContext))
            throw new InvalidOperationException();
    }
    async Task Listen() {
        // The parent pipe must remain open. No re-connect or pairing on our own.
        string id = Console.ReadLine();
        if (String.IsNullOrEmpty(id) || id.Length > 1024 || Console.ReadLine() != "duoshan-only") return;
        var stop = Task.Run(() => Console.ReadLine());
        var devices = await Paired();
        if (!devices.Any(d => d.Id == id) || stop.IsCompleted) throw new InvalidOperationException();
        RequireUiThread();
        using (var phone = await BluetoothLEDevice.FromIdAsync(id).ToTask()) {
            if (phone == null || !phone.DeviceInformation.Pairing.IsPaired || stop.IsCompleted) throw new InvalidOperationException();
            var result = await phone.GetGattServicesForUuidAsync(ServiceId, BluetoothCacheMode.Uncached).ToTask();
            if (result.Status != GattCommunicationStatus.Success || result.Services.Count != 1 || stop.IsCompleted) {
                Emit(new { kind = "unavailable" }); return;
            }
            using (var service = result.Services[0]) {
                var point = await Characteristic(service, PointId);
                var data = await Characteristic(service, DataId);
                var source = await Characteristic(service, SourceId);
                if (stop.IsCompleted) return;
                data.ValueChanged += OnFragment;
                source.ValueChanged += OnEvent;
                phone.ConnectionStatusChanged += OnConnection;
                try {
                    await Subscribe(data);
                    if (stop.IsCompleted) return;
                    await Subscribe(source);
                    if (stop.IsCompleted) return;
                    Emit(new { kind = "listening" });
                    Task receive = Receive(point);
                    Task end = await Task.WhenAny(receive, stop, disconnected.Task);
                    if (end == receive) await receive;
                    if (end == disconnected.Task) Emit(new { kind = "disconnected" });
                } finally {
                    lock (gate) { stopped = true; pending.Clear(); active.Clear(); }
                    source.ValueChanged -= OnEvent;
                    data.ValueChanged -= OnFragment;
                    phone.ConnectionStatusChanged -= OnConnection;
                }
            }
        }
    }

    static void Check(bool ok) {
        if (!ok) throw new InvalidDataException();
    }
    // Synthetic fragments only. The test never enumerates Bluetooth devices.
    static async Task Test() {
        RequireUiThread();
        int mainThread = Thread.CurrentThread.ManagedThreadId;
        await Task.Delay(15);
        RequireUiThread();
        Check(Thread.CurrentThread.ManagedThreadId == mainThread);
        var old = new byte[] { 0, 4, 4, 1, 21, 0, 0, 0 };
        Check(!NewEvent(old));
        old[1] = 0;
        Check(NewEvent(old));
        old[0] = 2;
        Check(!NewEvent(old));
        old[0] = 0; old[2] = 1;
        Check(!NewEvent(old));
        old[2] = 11;
        Check(NewEvent(old));
        old[0] = 1;
        Check(!NewEvent(old));
        var packet = new List<byte>(new byte[] { 0, 21, 0, 0, 0, 1, 3, 0 });
        packet.AddRange(Encoding.UTF8.GetBytes("友"));
        packet.AddRange(new byte[] { 3, 6, 0 });
        packet.AddRange(Encoding.UTF8.GetBytes("你好"));
        for (int i = 1; i < packet.Count; i++) {
            var reply = new Reply(21, true);
            reply.Feed(packet.Take(i).ToArray());
            Check(!reply.Complete.Task.IsCompleted);
            reply.Feed(packet.Skip(i).ToArray());
            string[] card = await reply.Complete.Task;
            Check(card[0] == "友" && card[1] == "你好");
        }
        var mismatched = new Reply(22, true);
        mismatched.Feed(packet.ToArray());
        Check(mismatched.Complete.Task.IsCanceled);
        var calls = new List<bool>();
        var other = await ForDuoshan(preview => {
            calls.Add(preview);
            return Task.FromResult(new [] { "another.application" });
        }, () => true);
        Check(other == null && calls.Count == 1 && !calls[0]);
        var removed = await ForDuoshan(preview => {
            calls.Add(preview);
            return Task.FromResult(new [] { Bundle });
        }, () => calls.Count == 1);
        Check(removed == null && calls.Count == 2 && !calls[1]);
        var allowed = await ForDuoshan(preview => Task.FromResult(preview ?
            new [] { "小林", "周末一起爬山吗" } : new [] { Bundle }), () => true);
        Check(allowed[1] == "周末一起爬山吗");
        Check(Card("友", "验证码 123456")[1] == "敏感通知，内容已隐藏");
        Check(Card("友", "通知")[1] == "通知没有可用预览");
        Emit(new { kind = "tested", fragments = packet.Count - 1, uiThread = true });
    }

    static async Task Run(string action) {
        if (action == "--self-test") { await Test(); return; }
        if (action == "--check") {
            var adapter = await BluetoothAdapter.GetDefaultAsync().ToTask();
            RequireUiThread();
            Emit(new { kind = "adapter", available = adapter != null && adapter.IsLowEnergySupported });
        } else if (action == "--list") {
            var paired = await Paired();
            Emit(new { kind = "paired", devices = paired.Select(d => new { name = Clean(d.Name, 60), id = d.Id }).ToArray() });
        } else if (action == "--listen") await new PhonePreview().Listen();
    }
    [STAThread]
    static int Main(string[] args) {
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.InputEncoding = new UTF8Encoding(false);
        try {
            if (args.Length != 1) return 1;
            // FromIdAsync must run on a UI thread. Use a message loop even
            // though this helper has no application windows of its own.
            int code = 1;
            using (var pump = new Forms.ApplicationContext())
            using (var ui = new Forms.WindowsFormsSynchronizationContext()) {
                SynchronizationContext.SetSynchronizationContext(ui);
                ui.Post(async state => {
                    try {
                        await Run(args[0]);
                        code = 0;
                    } catch { Emit(new { kind = "unavailable" }); }
                    finally { pump.ExitThread(); }
                }, null);
                Forms.Application.Run(pump);
                SynchronizationContext.SetSynchronizationContext(null);
            }
            return code;
        } catch { Emit(new { kind = "unavailable" }); return 1; }
    }
}
