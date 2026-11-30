namespace CapEtEscales;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();

        // Affiche le splash screen design automatiquement au lancement de la version portable autonome
        var hasExternalWwwroot = File.Exists(Path.Combine(AppContext.BaseDirectory, "wwwroot", "index.html"));
        SplashForm? splash = null;

        if (!hasExternalWwwroot)
        {
            splash = new SplashForm();
            splash.Show();
            Application.DoEvents();
        }

        Application.Run(new MainForm(splash));
    }
}
