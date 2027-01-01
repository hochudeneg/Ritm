using System;
using System.IO;
using System.Drawing;
using System.Reflection;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
[assembly: AssemblyTitle("Ритм · Тестовая сборка")]
[assembly: AssemblyProduct("Ритм")]
[assembly: AssemblyVersion("0.0.7.0")]
[assembly: AssemblyFileVersion("0.0.7.0")]
[assembly: AssemblyInformationalVersion("0.0.7-test")]

static class Program {
    internal static string root = Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"data");
    internal static byte[] Resource(string name) {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var copy = new MemoryStream()) { stream.CopyTo(copy); return copy.ToArray(); }
    }
    [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern IntPtr LoadLibrary(string path);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [STAThread] static void Main(){
#if TEST
        root=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"TestProfile");
#endif
        bool first;
        using(var mutex=new Mutex(true,"Local\\RitmFinance_2027_"+(Path.GetFileName(root)=="TestProfile"?"TestProfile":"RitmFinance"),out first)){
            if(!first){ MessageBox.Show("Ритм уже открыт."); return; }
            try{
                SetProcessDPIAware();
                Application.EnableVisualStyles();
                Directory.CreateDirectory(root);
                var runtime=Path.Combine(root,"runtime");
                Directory.CreateDirectory(runtime);
                var dll=Path.Combine(runtime,"WebView2Loader.dll");
                File.WriteAllBytes(dll,Resource("Loader"));
                if(LoadLibrary(dll)==IntPtr.Zero) throw new Exception("Не удалось загрузить WebView2.");
                AppDomain.CurrentDomain.AssemblyResolve+=(sender,e)=>{
                    var name=new AssemblyName(e.Name).Name;
                    if(name=="Microsoft.Web.WebView2.WinForms"||name=="Microsoft.Web.WebView2.Core") return Assembly.Load(Resource(name));
                    return null;
                };
                using(var guard=new FileStream(Path.Combine(root,"session.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None))
                    Run();
            } catch(Exception ex){ Fail(ex); }
        }
    }
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void Run(){ Application.Run(new MainForm()); }
    internal static void Fail(Exception ex){
#if TEST
        File.WriteAllText(Path.Combine(root,"error.txt"),ex.ToString());Environment.ExitCode=1;
#else
        MessageBox.Show(ex.Message+Environment.NewLine+"Данные находятся в "+root,"Ритм",MessageBoxButtons.OK,MessageBoxIcon.Error);
#endif
    }
}
[ComVisible(true),ClassInterface(ClassInterfaceType.AutoDual)]
public class Ledger {
    private readonly string file=Path.Combine(Program.root,"finance.json");
    public string Read(){
        if(File.Exists(file))return File.ReadAllText(file);
        if(File.Exists(file+".bak")||File.Exists(file+".tmp"))
            throw new IOException("Не найден основной журнал. Восстановите его из копии в папке data.");
        return "{}";
    }
    public void Save(string json){
        if(!json.StartsWith("{\"version\":1,"))throw new Exception("Неверная версия файла.");
        string tmp=file+".tmp";
        using(var stream=new FileStream(tmp,FileMode.Create,FileAccess.Write,FileShare.None)){
            var bytes=Encoding.UTF8.GetBytes(json);
            stream.Write(bytes,0,bytes.Length);
            stream.Flush(true);
        }
        if(File.Exists(file)) File.Replace(tmp,file,file+".bak"); else File.Move(tmp,file);
    }
}
class MainForm:Form{
    WebView2 web=new WebView2();
    NotifyIcon tray=new NotifyIcon();
    public MainForm(){
        Text="Ритм 0.0.7  ·  Тестовая сборка";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen;
        MinimumSize=new Size(650,530);
        Size=new Size(Math.Min(1180,Screen.PrimaryScreen.WorkingArea.Width),Math.Min(930,Screen.PrimaryScreen.WorkingArea.Height));
        BackColor=Color.FromArgb(20,21,22);
        web.DefaultBackgroundColor=BackColor;
        web.Dock=DockStyle.Fill;
        Controls.Add(web);
        tray.Icon=Icon;
        tray.Text=Text;
        tray.BalloonTipClicked+=(s,e)=>{WindowState=FormWindowState.Normal;Activate();};
        FormClosed+=(s,e)=>tray.Dispose();
#if TEST
        Opacity=0; ShowInTaskbar=false;
#endif
        Shown+=Initialize;
    }
    async void Initialize(object sender,EventArgs args){
        try {
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.root,"runtime","WebView"));
            await web.EnsureCoreWebView2Async(env);
            var core=web.CoreWebView2;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsZoomControlEnabled=false;
            web.AllowExternalDrop=false;
            core.NewWindowRequested+=(s,e)=>e.Handled=true;
            bool started=false;
            core.NavigationStarting+=(s,e)=>{e.Cancel=started;started=true;};
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.WebMessageReceived+=(s,e)=>{
#if !TEST
                if(e.WebMessageAsJson=="\"reminder\""){
                    tray.Visible=true;
                    tray.ShowBalloonTip(7000,"Ритм","Есть платежи, которые стоит проверить.",ToolTipIcon.Info);
                }
#endif
            };
            core.AddHostObjectToScript("ledger",new Ledger());
#if TEST
            core.NavigationCompleted+=async(s,e)=>{
                try {
                    await System.Threading.Tasks.Task.Delay(700);
                    var result=await core.ExecuteScriptAsync(Encoding.UTF8.GetString(Program.Resource("test")));
                    File.WriteAllText(Path.Combine(Program.root,"result.txt"),result);
                    using(var output=File.Create(Path.Combine(Program.root,"screen.png")))
                        await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
                }catch(Exception ex){Program.Fail(ex);}
                Close();
            };
#endif
            var changes=System.Net.WebUtility.HtmlEncode(Encoding.UTF8.GetString(Program.Resource("changes")));
            core.NavigateToString(Encoding.UTF8.GetString(Program.Resource("app")).Replace("<!--changes-->",changes));
        }catch(Exception ex){Program.Fail(ex);Close();}
    }
}
