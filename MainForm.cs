using System.Diagnostics;
using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace CapEtEscales;

public sealed class MainForm : Form
{
    private const string VirtualHostName = "cap-escales.local";

    // Hôtes autorisés pour le bridge HTTP natif (contourne CORS pour les API de vols temps réel)
    private static readonly HashSet<string> AllowedProxyHosts = new(StringComparer.OrdinalIgnoreCase)
    {
        "api.duffel.com",
        "serpapi.com"
    };

    private static readonly HttpClient SharedHttpClient = new()
    {
        Timeout = TimeSpan.FromSeconds(45)
    };

    private readonly WebView2 _webView;
    private readonly Label _loadingLabel;
    private readonly SplashForm? _splash;
    private bool _splashReleased;
    private volatile bool _closeAborted;
    private bool _hasActiveTrip;
    private bool _isTripSaved;
    private string _activeTripLabel = string.Empty;
    private bool _allowCloseWithoutPrompt;
    private bool _closingAfterSave;
    private string _lastRightClickText = string.Empty;
    private DateTime _lastRightClickUtc = DateTime.MinValue;
    private string _userManualPath = string.Empty;
    private bool _isAppFullscreen;
    private FormBorderStyle _prevBorderStyle = FormBorderStyle.Sizable;
    private FormWindowState _prevWindowState = FormWindowState.Normal;
    private Rectangle _prevBounds;

    public MainForm(SplashForm? splash = null)
    {
        _splash = splash;
        Text = "Cap & Escales — Assistant de Planification de Vacances & Vols";
        Width = 1440;
        Height = 900;
        MinimumSize = new Size(960, 680);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(248, 245, 240);

        if (_splash is not null)
        {
            Opacity = 0.0;
        }

        LoadWindowIcon();

        _loadingLabel = new Label
        {
            Text = "Cap & Escales\nAssistant de planification de vacances & transports\n\n© 2026 Arnaud Donne — Chargement...",
            Dock = DockStyle.Fill,
            TextAlign = ContentAlignment.MiddleCenter,
            Font = new Font("Segoe UI", 14F, FontStyle.Bold),
            ForeColor = Color.FromArgb(248, 245, 240),
            BackColor = Color.FromArgb(6, 78, 112)
        };

        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            Visible = false,
            DefaultBackgroundColor = Color.FromArgb(6, 78, 112)
        };

        Controls.Add(_webView);
        Controls.Add(_loadingLabel);

        Load += MainForm_Load;
        FormClosing += MainForm_FormClosing;
    }

    private void MainForm_FormClosing(object? sender, FormClosingEventArgs e)
    {
        if (_allowCloseWithoutPrompt ||
            e.CloseReason is CloseReason.WindowsShutDown or CloseReason.TaskManagerClosing ||
            !_hasActiveTrip)
        {
            return;
        }

        var tripSuffix = string.IsNullOrWhiteSpace(_activeTripLabel) ? "" : $" (« {_activeTripLabel} »)";
        var message = _isTripSaved
            ? $"Un voyage est actuellement ouvert{tripSuffix}.\n\nPensez à sauvegarder vos dernières modifications avant de quitter.\n\n• Oui : Sauvegarder et fermer\n• Non : Fermer maintenant\n• Annuler : Rester dans l'application"
            : $"Votre voyage en cours{tripSuffix} n'a pas encore été sauvegardé dans « Mes voyages ».\n\nSouhaitez-vous le sauvegarder avant de fermer Cap & Escales ?\n\n• Oui : Sauvegarder et fermer\n• Non : Fermer sans sauvegarder\n• Annuler : Rester dans l'application";

        var result = MessageBox.Show(
            this,
            message,
            "Cap & Escales — Sauvegarder avant de fermer ?",
            MessageBoxButtons.YesNoCancel,
            MessageBoxIcon.Warning,
            MessageBoxDefaultButton.Button1
        );

        if (result == DialogResult.Cancel)
        {
            e.Cancel = true;
            return;
        }

        if (result == DialogResult.No)
        {
            _allowCloseWithoutPrompt = true;
            return;
        }

        // DialogResult.Yes : demander au frontend de sauvegarder puis fermer
        e.Cancel = true;
        if (_closingAfterSave)
        {
            return;
        }

        _closingAfterSave = true;
        _closeAborted = false;
        try
        {
            _webView.CoreWebView2?.PostWebMessageAsJson("{\"type\":\"save_and_close\"}");
        }
        catch
        {
            _allowCloseWithoutPrompt = true;
            BeginInvoke(new Action(Close));
            return;
        }

        _ = Task.Delay(900).ContinueWith(_ =>
        {
            // N'exécute pas la fermeture de secours si le frontend a annulé (ex: localStorage plein)
            if (!IsDisposed && IsHandleCreated && !_allowCloseWithoutPrompt && !_closeAborted)
            {
                BeginInvoke(new Action(() =>
                {
                    if (_closeAborted) return;
                    _allowCloseWithoutPrompt = true;
                    Close();
                }));
            }
        });
    }

    private async void MainForm_Load(object? sender, EventArgs e)
    {
        try
        {
            _splash?.UpdateProgress("Préparation des ressources portables…", 0.28);

            var (wwwrootPath, isStandalonePortable) = await Task.Run(ResolveWwwrootPath);
            _userManualPath = await Task.Run(EnsureUserManualDocxNextToExecutable);
            if (wwwrootPath is null)
            {
                ReleaseSplashImmediately();
                MessageBox.Show(
                    "Les fichiers d'interface 'wwwroot' sont introuvables.",
                    "Cap & Escales — Erreur de démarrage",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                Close();
                return;
            }

            _splash?.UpdateProgress("Initialisation du moteur d'affichage WebView2…", 0.58);

            var userDataDir = ResolveUserDataDir(isStandalonePortable);
            Directory.CreateDirectory(userDataDir);

            var environment = await CoreWebView2Environment.CreateAsync(
                browserExecutableFolder: null,
                userDataFolder: userDataDir
            );

            await _webView.EnsureCoreWebView2Async(environment);
            _splash?.UpdateProgress("Chargement de l'interface Cap & Escales…", 0.86);

            var core = _webView.CoreWebView2;

            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.AreDevToolsEnabled = true;
            core.Settings.IsZoomControlEnabled = true;

            // Sert le dossier wwwroot sur https://cap-escales.local sans serveur TCP ni port ouvert
            core.SetVirtualHostNameToFolderMapping(
                VirtualHostName,
                wwwrootPath,
                CoreWebView2HostResourceAccessKind.Allow
            );

            // Bridge HTTP natif pour les API de vols temps réel (SerpApi, Duffel)
            core.WebMessageReceived += async (_, args) =>
            {
                await HandleWebMessageAsync(core, args.WebMessageAsJson);
            };

            // Ouvre les liens externes dans le navigateur par défaut
            core.NewWindowRequested += (_, args) =>
            {
                if (IsExternalHttpUri(args.Uri))
                {
                    args.Handled = true;
                    OpenInSystemBrowser(args.Uri);
                }
            };

            core.NavigationStarting += (_, args) =>
            {
                if (IsExternalHttpUri(args.Uri))
                {
                    args.Cancel = true;
                    OpenInSystemBrowser(args.Uri);
                }
            };

            core.NavigationCompleted += async (_, _) =>
            {
                _loadingLabel.Visible = false;
                _webView.Visible = true;
                PostHostCapabilities(core);
                await RevealMainWindowAndCloseSplashAsync();
            };

            core.ContextMenuRequested += (_, args) =>
            {
                try
                {
                    var target = args.ContextMenuTarget;
                    var rawQuery = target.HasSelection && !string.IsNullOrWhiteSpace(target.SelectionText)
                        ? target.SelectionText
                        : (!string.IsNullOrWhiteSpace(target.LinkText)
                            ? target.LinkText
                            : ((DateTime.UtcNow - _lastRightClickUtc).TotalSeconds <= 2.5 ? _lastRightClickText : string.Empty));

                    var cleanQuery = string.Join(" ", (rawQuery ?? string.Empty).Split(new[] { '\r', '\n', '\t' }, StringSplitOptions.RemoveEmptyEntries)).Trim();
                    if (string.IsNullOrWhiteSpace(cleanQuery))
                    {
                        return;
                    }
                    if (cleanQuery.Length > 140)
                    {
                        cleanQuery = cleanQuery[..140].Trim();
                    }
                    var preview = cleanQuery.Length > 38 ? cleanQuery[..37].TrimEnd() + "…" : cleanQuery;

                    var googleSearchItem = core.Environment.CreateContextMenuItem(
                        $"🔍 Rechercher « {preview} » avec Google",
                        null,
                        CoreWebView2ContextMenuItemKind.Command
                    );
                    var querySnapshot = cleanQuery;
                    googleSearchItem.CustomItemSelected += (_, _) =>
                    {
                        OpenInSystemBrowser($"https://www.google.com/search?q={Uri.EscapeDataString(querySnapshot)}");
                    };

                    var googleMapsItem = core.Environment.CreateContextMenuItem(
                        $"📍 Voir « {preview} » sur Google Maps",
                        null,
                        CoreWebView2ContextMenuItemKind.Command
                    );
                    googleMapsItem.CustomItemSelected += (_, _) =>
                    {
                        OpenInSystemBrowser($"https://www.google.com/maps/search/?api=1&query={Uri.EscapeDataString(querySnapshot)}");
                    };

                    var separatorItem = core.Environment.CreateContextMenuItem(
                        string.Empty,
                        null,
                        CoreWebView2ContextMenuItemKind.Separator
                    );

                    args.MenuItems.Insert(0, googleSearchItem);
                    args.MenuItems.Insert(1, googleMapsItem);
                    args.MenuItems.Insert(2, separatorItem);
                }
                catch
                {
                    // Ignore si le menu contextuel ne peut pas être enrichi
                }
            };

            core.Navigate($"https://{VirtualHostName}/index.html");
        }
        catch (WebView2RuntimeNotFoundException)
        {
            ReleaseSplashImmediately();
            MessageBox.Show(
                "Le runtime Microsoft Edge WebView2 est requis pour exécuter Cap & Escales.\n" +
                "Téléchargez-le gratuitement sur https://developer.microsoft.com/microsoft-edge/webview2/",
                "Runtime WebView2 manquant",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning
            );
            Close();
        }
        catch (Exception ex)
        {
            ReleaseSplashImmediately();
            MessageBox.Show(
                $"Erreur lors de l'initialisation de l'application :\n{ex.Message}",
                "Cap & Escales — Erreur",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error
            );
            Close();
        }
    }

    private async Task RevealMainWindowAndCloseSplashAsync()
    {
        if (_splashReleased) return;
        _splashReleased = true;

        if (_splash is not null)
        {
            _splash.UpdateProgress("Prêt ! Ouverture de votre espace voyage…", 1.0);
            var minDisplayMs = 1500;
            var remainingMs = (int)(minDisplayMs - _splash.Elapsed.TotalMilliseconds);
            if (remainingMs > 0)
            {
                await Task.Delay(remainingMs);
            }

            if (!IsDisposed)
            {
                Opacity = 1.0;
                Activate();
            }

            _splash.FadeOutAndClose();
        }
        else if (!IsDisposed && Opacity < 1.0)
        {
            Opacity = 1.0;
        }
    }

    private void ReleaseSplashImmediately()
    {
        if (_splashReleased) return;
        _splashReleased = true;

        if (_splash is not null && !_splash.IsDisposed)
        {
            _splash.Close();
        }

        if (!IsDisposed)
        {
            Opacity = 1.0;
        }
    }

    /// <summary>
    /// Traite les messages WebView2 (état du voyage pour la fermeture et bridge HTTP autorisé).
    /// </summary>
    private async Task HandleWebMessageAsync(CoreWebView2 core, string messageJson)
    {
        string requestId = string.Empty;
        try
        {
            using var doc = JsonDocument.Parse(messageJson);
            var root = doc.RootElement;

            if (!root.TryGetProperty("type", out var typeProp))
            {
                return;
            }

            var msgType = typeProp.GetString();
            if (msgType == "context_hint")
            {
                var hintText = root.TryGetProperty("text", out var hintProp) ? (hintProp.GetString() ?? string.Empty) : string.Empty;
                _lastRightClickText = hintText.Trim();
                _lastRightClickUtc = DateTime.UtcNow;
                return;
            }

            if (msgType == "host_ping")
            {
                PostHostCapabilities(core);
                return;
            }

            if (msgType == "trip_state")
            {
                _hasActiveTrip = root.TryGetProperty("hasActiveTrip", out var hasProp) && hasProp.ValueKind == JsonValueKind.True;
                _isTripSaved = root.TryGetProperty("isTripSaved", out var savedProp) && savedProp.ValueKind == JsonValueKind.True;
                _activeTripLabel = root.TryGetProperty("tripLabel", out var lblProp) && lblProp.ValueKind == JsonValueKind.String
                    ? (lblProp.GetString() ?? string.Empty)
                    : string.Empty;
                return;
            }

            if (msgType == "close_confirmed")
            {
                _allowCloseWithoutPrompt = true;
                if (!IsDisposed && IsHandleCreated)
                {
                    BeginInvoke(new Action(Close));
                }
                return;
            }

            if (msgType == "close_aborted")
            {
                // Annule la fermeture différée lorsque la sauvegarde localStorage a échoué
                _closeAborted = true;
                _closingAfterSave = false;
                return;
            }

            if (msgType == "dpapi_protect")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? reqIdProp.GetString() ?? string.Empty : string.Empty;
                var rawVal = root.TryGetProperty("value", out var valProp) ? (valProp.GetString() ?? string.Empty) : string.Empty;
                try
                {
                    var bytes = Encoding.UTF8.GetBytes(rawVal);
                    var encrypted = ProtectedData.Protect(bytes, null, DataProtectionScope.CurrentUser);
                    core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                    {
                        type = "dpapi_protect_result",
                        requestId,
                        ok = true,
                        value = "dpapi:" + Convert.ToBase64String(encrypted)
                    }));
                }
                catch (Exception ex)
                {
                    core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                    {
                        type = "dpapi_protect_result",
                        requestId,
                        ok = false,
                        error = ex.Message
                    }));
                }
                return;
            }

            if (msgType == "dpapi_unprotect")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? reqIdProp.GetString() ?? string.Empty : string.Empty;
                var rawVal = root.TryGetProperty("value", out var valProp) ? (valProp.GetString() ?? string.Empty) : string.Empty;
                try
                {
                    var b64 = rawVal.StartsWith("dpapi:", StringComparison.Ordinal) ? rawVal["dpapi:".Length..] : rawVal;
                    var decrypted = ProtectedData.Unprotect(Convert.FromBase64String(b64), null, DataProtectionScope.CurrentUser);
                    core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                    {
                        type = "dpapi_unprotect_result",
                        requestId,
                        ok = true,
                        value = Encoding.UTF8.GetString(decrypted)
                    }));
                }
                catch (Exception ex)
                {
                    core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                    {
                        type = "dpapi_unprotect_result",
                        requestId,
                        ok = false,
                        error = ex.Message
                    }));
                }
                return;
            }

            if (msgType == "pick_folder")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? (reqIdProp.GetString() ?? string.Empty) : string.Empty;
                var initialDir = root.TryGetProperty("initialDirectory", out var initProp) ? (initProp.GetString() ?? string.Empty) : string.Empty;
                var description = root.TryGetProperty("description", out var descProp) && !string.IsNullOrWhiteSpace(descProp.GetString())
                    ? descProp.GetString()!
                    : "Choisissez le dossier par défaut pour vos sauvegardes et exports Cap & Escales";

                if (IsDisposed || !IsHandleCreated) return;

                BeginInvoke(new Action(() =>
                {
                    try
                    {
                        using var dialog = new FolderBrowserDialog
                        {
                            Description = description,
                            UseDescriptionForTitle = true,
                            ShowNewFolderButton = true,
                            InitialDirectory = (!string.IsNullOrWhiteSpace(initialDir) && Directory.Exists(initialDir))
                                ? initialDir
                                : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
                        };

                        if (dialog.ShowDialog(this) == DialogResult.OK && !string.IsNullOrWhiteSpace(dialog.SelectedPath))
                        {
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "pick_folder_result",
                                requestId,
                                ok = true,
                                canceled = false,
                                directory = dialog.SelectedPath
                            }));
                        }
                        else
                        {
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "pick_folder_result",
                                requestId,
                                ok = false,
                                canceled = true
                            }));
                        }
                    }
                    catch (Exception ex)
                    {
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "pick_folder_result",
                            requestId,
                            ok = false,
                            canceled = false,
                            error = ex.Message
                        }));
                    }
                }));
                return;
            }

            if (msgType == "open_user_manual")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? (reqIdProp.GetString() ?? string.Empty) : string.Empty;
                var revealOnly = root.TryGetProperty("revealOnly", out var revProp) && revProp.ValueKind == JsonValueKind.True;

                if (IsDisposed || !IsHandleCreated) return;

                BeginInvoke(new Action(() =>
                {
                    try
                    {
                        var refreshedPath = EnsureUserManualDocxNextToExecutable();
                        if (!string.IsNullOrWhiteSpace(refreshedPath))
                        {
                            _userManualPath = refreshedPath;
                        }

                        if (string.IsNullOrWhiteSpace(_userManualPath) || !File.Exists(_userManualPath))
                        {
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "open_user_manual_result",
                                requestId,
                                ok = false,
                                error = "Le fichier Manuel_Utilisateur_Cap_et_Escales.docx est introuvable."
                            }));
                            return;
                        }

                        if (revealOnly)
                        {
                            Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{_userManualPath}\"")
                            {
                                UseShellExecute = true
                            });
                        }
                        else
                        {
                            Process.Start(new ProcessStartInfo(_userManualPath)
                            {
                                UseShellExecute = true
                            });
                        }

                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "open_user_manual_result",
                            requestId,
                            ok = true,
                            filePath = _userManualPath
                        }));
                    }
                    catch (Exception ex)
                    {
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "open_user_manual_result",
                            requestId,
                            ok = false,
                            filePath = _userManualPath,
                            error = ex.Message
                        }));
                    }
                }));
                return;
            }

            if (msgType == "open_folder")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? (reqIdProp.GetString() ?? string.Empty) : string.Empty;
                var dirPath = root.TryGetProperty("directory", out var dirProp) ? (dirProp.GetString() ?? string.Empty) : string.Empty;

                if (IsDisposed || !IsHandleCreated) return;

                BeginInvoke(new Action(() =>
                {
                    try
                    {
                        var targetDir = (!string.IsNullOrWhiteSpace(dirPath) && Directory.Exists(dirPath))
                            ? dirPath
                            : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
                        Process.Start(new ProcessStartInfo("explorer.exe", $"\"{targetDir}\"")
                        {
                            UseShellExecute = true
                        });
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "open_folder_result",
                            requestId,
                            ok = true,
                            directory = targetDir
                        }));
                    }
                    catch (Exception ex)
                    {
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "open_folder_result",
                            requestId,
                            ok = false,
                            error = ex.Message
                        }));
                    }
                }));
                return;
            }

            if (msgType == "save_trip_file")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? (reqIdProp.GetString() ?? string.Empty) : string.Empty;
                var suggestedName = SanitizeWindowsFileName(
                    root.TryGetProperty("suggestedFileName", out var fnProp) ? fnProp.GetString() : null,
                    "Voyage.capescales"
                );
                var content = root.TryGetProperty("content", out var contentProp) ? (contentProp.GetString() ?? string.Empty) : string.Empty;
                var lastDir = root.TryGetProperty("lastDirectory", out var dirProp) ? (dirProp.GetString() ?? string.Empty) : string.Empty;
                var promptContent = root.TryGetProperty("promptContent", out var prProp) ? (prProp.GetString() ?? string.Empty) : string.Empty;
                var rawJsonContent = root.TryGetProperty("rawJsonContent", out var rjProp) ? (rjProp.GetString() ?? string.Empty) : string.Empty;

                if (IsDisposed || !IsHandleCreated) return;

                BeginInvoke(new Action(() =>
                {
                    try
                    {
                        using var dialog = new SaveFileDialog
                        {
                            Title = "Choisir l'emplacement de sauvegarde du voyage — Cap & Escales",
                            Filter = "Voyage Cap & Escales (*.capescales)|*.capescales|Tous les fichiers (*.*)|*.*",
                            DefaultExt = "capescales",
                            AddExtension = true,
                            OverwritePrompt = true,
                            FileName = suggestedName,
                            InitialDirectory = (!string.IsNullOrWhiteSpace(lastDir) && Directory.Exists(lastDir))
                                ? lastDir
                                : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
                        };

                        if (dialog.ShowDialog(this) == DialogResult.OK)
                        {
                            var utf8NoBom = new UTF8Encoding(false);
                            File.WriteAllText(dialog.FileName, content, utf8NoBom);

                            var sidecarFiles = new List<string>();
                            var savedDir = Path.GetDirectoryName(dialog.FileName) ?? string.Empty;
                            var baseName = Path.GetFileNameWithoutExtension(dialog.FileName);
                            if (!string.IsNullOrEmpty(savedDir) && !string.IsNullOrEmpty(baseName))
                            {
                                if (!string.IsNullOrWhiteSpace(promptContent))
                                {
                                    var promptPath = Path.Combine(savedDir, $"{baseName} - Prompt IA.txt");
                                    File.WriteAllText(promptPath, promptContent, utf8NoBom);
                                    sidecarFiles.Add(Path.GetFileName(promptPath));
                                }
                                if (!string.IsNullOrWhiteSpace(rawJsonContent))
                                {
                                    var jsonPath = Path.Combine(savedDir, $"{baseName} - Resultat IA.json");
                                    File.WriteAllText(jsonPath, rawJsonContent, utf8NoBom);
                                    sidecarFiles.Add(Path.GetFileName(jsonPath));
                                }
                            }

                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "save_trip_file_result",
                                requestId,
                                ok = true,
                                canceled = false,
                                filePath = dialog.FileName,
                                directory = savedDir,
                                sidecarFiles
                            }));
                        }
                        else
                        {
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "save_trip_file_result",
                                requestId,
                                ok = false,
                                canceled = true
                            }));
                        }
                    }
                    catch (Exception ex)
                    {
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "save_trip_file_result",
                            requestId,
                            ok = false,
                            canceled = false,
                            error = ex.Message
                        }));
                    }
                }));
                return;
            }

            if (msgType == "load_trip_file")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? (reqIdProp.GetString() ?? string.Empty) : string.Empty;
                var lastDir = root.TryGetProperty("lastDirectory", out var dirProp) ? (dirProp.GetString() ?? string.Empty) : string.Empty;

                if (IsDisposed || !IsHandleCreated) return;

                BeginInvoke(new Action(() =>
                {
                    try
                    {
                        using var dialog = new OpenFileDialog
                        {
                            Title = "Charger un voyage sauvegardé — Cap & Escales",
                            Filter = "Voyage Cap & Escales (*.capescales;*.json)|*.capescales;*.json|Tous les fichiers (*.*)|*.*",
                            CheckFileExists = true,
                            Multiselect = false,
                            InitialDirectory = (!string.IsNullOrWhiteSpace(lastDir) && Directory.Exists(lastDir))
                                ? lastDir
                                : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
                        };

                        if (dialog.ShowDialog(this) == DialogResult.OK)
                        {
                            var fileContent = File.ReadAllText(dialog.FileName, Encoding.UTF8);
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "load_trip_file_result",
                                requestId,
                                ok = true,
                                canceled = false,
                                filePath = dialog.FileName,
                                fileName = Path.GetFileName(dialog.FileName),
                                directory = Path.GetDirectoryName(dialog.FileName) ?? string.Empty,
                                content = fileContent
                            }));
                        }
                        else
                        {
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "load_trip_file_result",
                                requestId,
                                ok = false,
                                canceled = true
                            }));
                        }
                    }
                    catch (Exception ex)
                    {
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "load_trip_file_result",
                            requestId,
                            ok = false,
                            canceled = false,
                            error = ex.Message
                        }));
                    }
                }));
                return;
            }

            if (msgType == "save_html_file")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? (reqIdProp.GetString() ?? string.Empty) : string.Empty;
                var suggestedName = SanitizeWindowsFileName(
                    root.TryGetProperty("suggestedFileName", out var fnProp) ? fnProp.GetString() : null,
                    "Cap et Escales - Road Book.html"
                );
                var content = root.TryGetProperty("content", out var contentProp) ? (contentProp.GetString() ?? string.Empty) : string.Empty;
                var lastDir = root.TryGetProperty("lastDirectory", out var dirProp) ? (dirProp.GetString() ?? string.Empty) : string.Empty;
                var dialogTitle = root.TryGetProperty("dialogTitle", out var titleProp) && !string.IsNullOrWhiteSpace(titleProp.GetString())
                    ? titleProp.GetString()!
                    : "Enregistrer le Road Book Smartphone — Cap & Escales";
                var revealInExplorer = root.TryGetProperty("revealInExplorer", out var revProp) && revProp.ValueKind == JsonValueKind.True;
                var autoSave = root.TryGetProperty("autoSave", out var autoProp) && autoProp.ValueKind == JsonValueKind.True;
                var postActionUrl = root.TryGetProperty("postActionUrl", out var urlActionProp) ? (urlActionProp.GetString() ?? string.Empty) : string.Empty;

                if (IsDisposed || !IsHandleCreated) return;

                BeginInvoke(new Action(() =>
                {
                    try
                    {
                        string? savedPath = null;

                        if (autoSave)
                        {
                            var downloadsDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
                            var targetDir = (!string.IsNullOrWhiteSpace(lastDir) && Directory.Exists(lastDir))
                                ? lastDir
                                : (Directory.Exists(downloadsDir)
                                    ? downloadsDir
                                    : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments));
                            Directory.CreateDirectory(targetDir);
                            savedPath = Path.Combine(targetDir, suggestedName);
                            File.WriteAllText(savedPath, content, new UTF8Encoding(false));
                        }
                        else
                        {
                            using var dialog = new SaveFileDialog
                            {
                                Title = dialogTitle,
                                Filter = "Road Book Smartphone (*.html)|*.html|Tous les fichiers (*.*)|*.*",
                                DefaultExt = "html",
                                AddExtension = true,
                                OverwritePrompt = true,
                                FileName = suggestedName,
                                InitialDirectory = (!string.IsNullOrWhiteSpace(lastDir) && Directory.Exists(lastDir))
                                    ? lastDir
                                    : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
                            };

                            if (dialog.ShowDialog(this) == DialogResult.OK)
                            {
                                File.WriteAllText(dialog.FileName, content, new UTF8Encoding(false));
                                savedPath = dialog.FileName;
                            }
                        }

                        if (!string.IsNullOrWhiteSpace(savedPath))
                        {
                            if (IsExternalHttpUri(postActionUrl))
                            {
                                OpenInSystemBrowser(postActionUrl);
                            }
                            else if (!string.IsNullOrWhiteSpace(postActionUrl) &&
                                Uri.TryCreate(postActionUrl, UriKind.Absolute, out var actionUri) &&
                                actionUri.Scheme == Uri.UriSchemeMailto)
                            {
                                try
                                {
                                    Process.Start(new ProcessStartInfo(actionUri.AbsoluteUri)
                                    {
                                        UseShellExecute = true
                                    });
                                }
                                catch
                                {
                                    // Ignore si le client mail n'a pas pu s'ouvrir
                                }
                            }
                            else
                            {
                                try
                                {
                                    Process.Start(new ProcessStartInfo(savedPath)
                                    {
                                        UseShellExecute = true
                                    });
                                }
                                catch
                                {
                                    // Ignore si le navigateur par défaut n'a pas pu s'ouvrir
                                }
                            }

                            if (revealInExplorer)
                            {
                                try
                                {
                                    Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{savedPath}\"")
                                    {
                                        UseShellExecute = true
                                    });
                                }
                                catch
                                {
                                    // Ignore si l'Explorateur n'a pas pu être ouvert
                                }
                            }

                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "save_html_file_result",
                                requestId,
                                ok = true,
                                canceled = false,
                                filePath = savedPath,
                                fileName = Path.GetFileName(savedPath),
                                directory = Path.GetDirectoryName(savedPath) ?? string.Empty
                            }));
                        }
                        else
                        {
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "save_html_file_result",
                                requestId,
                                ok = false,
                                canceled = true
                            }));
                        }
                    }
                    catch (Exception ex)
                    {
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "save_html_file_result",
                            requestId,
                            ok = false,
                            canceled = false,
                            error = ex.Message
                        }));
                    }
                }));
                return;
            }

            if (msgType == "open_file_action")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? (reqIdProp.GetString() ?? string.Empty) : string.Empty;
                var filePath = root.TryGetProperty("filePath", out var fpProp) ? (fpProp.GetString() ?? string.Empty) : string.Empty;
                var revealInExplorer = root.TryGetProperty("revealInExplorer", out var revProp) && revProp.ValueKind == JsonValueKind.True;
                var openUrl = root.TryGetProperty("openUrl", out var urlActionProp) ? (urlActionProp.GetString() ?? string.Empty) : string.Empty;

                if (IsDisposed || !IsHandleCreated) return;

                BeginInvoke(new Action(() =>
                {
                    try
                    {
                        if (revealInExplorer && !string.IsNullOrWhiteSpace(filePath) && File.Exists(filePath))
                        {
                            try
                            {
                                Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{filePath}\"")
                                {
                                    UseShellExecute = true
                                });
                            }
                            catch
                            {
                                // Ignore si l'Explorateur n'a pas pu être ouvert
                            }
                        }

                        if (IsExternalHttpUri(openUrl))
                        {
                            OpenInSystemBrowser(openUrl);
                        }
                        else if (!string.IsNullOrWhiteSpace(openUrl) &&
                            Uri.TryCreate(openUrl, UriKind.Absolute, out var actionUri) &&
                            actionUri.Scheme == Uri.UriSchemeMailto)
                        {
                            Process.Start(new ProcessStartInfo(actionUri.AbsoluteUri)
                            {
                                UseShellExecute = true
                            });
                        }

                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "open_file_action_result",
                            requestId,
                            ok = true
                        }));
                    }
                    catch (Exception ex)
                    {
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "open_file_action_result",
                            requestId,
                            ok = false,
                            error = ex.Message
                        }));
                    }
                }));
                return;
            }

            if (msgType == "save_binary_file")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? (reqIdProp.GetString() ?? string.Empty) : string.Empty;
                var suggestedName = SanitizeWindowsFileName(
                    root.TryGetProperty("suggestedFileName", out var fnProp) ? fnProp.GetString() : null,
                    "Cap et Escales - Carnet de voyage.docx"
                );
                var base64Content = root.TryGetProperty("base64Content", out var b64Prop) ? (b64Prop.GetString() ?? string.Empty) : string.Empty;
                var lastDir = root.TryGetProperty("lastDirectory", out var dirProp) ? (dirProp.GetString() ?? string.Empty) : string.Empty;
                var filter = root.TryGetProperty("filter", out var filterProp) && !string.IsNullOrWhiteSpace(filterProp.GetString())
                    ? filterProp.GetString()!
                    : "Document Microsoft Word (*.docx)|*.docx|Tous les fichiers (*.*)|*.*";
                var defaultExt = root.TryGetProperty("defaultExt", out var extProp) && !string.IsNullOrWhiteSpace(extProp.GetString())
                    ? extProp.GetString()!
                    : "docx";
                var dialogTitle = root.TryGetProperty("dialogTitle", out var titleProp) && !string.IsNullOrWhiteSpace(titleProp.GetString())
                    ? titleProp.GetString()!
                    : "Enregistrer le document Word — Cap & Escales";

                if (IsDisposed || !IsHandleCreated) return;

                BeginInvoke(new Action(() =>
                {
                    try
                    {
                        using var dialog = new SaveFileDialog
                        {
                            Title = dialogTitle,
                            Filter = filter,
                            DefaultExt = defaultExt,
                            AddExtension = true,
                            OverwritePrompt = true,
                            FileName = suggestedName,
                            InitialDirectory = (!string.IsNullOrWhiteSpace(lastDir) && Directory.Exists(lastDir))
                                ? lastDir
                                : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
                        };

                        if (dialog.ShowDialog(this) == DialogResult.OK)
                        {
                            var bytes = Convert.FromBase64String(base64Content);
                            File.WriteAllBytes(dialog.FileName, bytes);
                            try
                            {
                                Process.Start(new ProcessStartInfo(dialog.FileName) { UseShellExecute = true });
                            }
                            catch
                            {
                                // Ignore si l'application associée ne peut pas être lancée
                            }
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "save_binary_file_result",
                                requestId,
                                ok = true,
                                canceled = false,
                                filePath = dialog.FileName,
                                fileName = Path.GetFileName(dialog.FileName),
                                directory = Path.GetDirectoryName(dialog.FileName) ?? string.Empty
                            }));
                        }
                        else
                        {
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "save_binary_file_result",
                                requestId,
                                ok = false,
                                canceled = true
                            }));
                        }
                    }
                    catch (Exception ex)
                    {
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "save_binary_file_result",
                            requestId,
                            ok = false,
                            canceled = false,
                            error = ex.Message
                        }));
                    }
                }));
                return;
            }

            if (msgType == "save_pdf_file")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? (reqIdProp.GetString() ?? string.Empty) : string.Empty;
                var suggestedName = SanitizeWindowsFileName(
                    root.TryGetProperty("suggestedFileName", out var fnProp) ? fnProp.GetString() : null,
                    "Cap et Escales - Carnet de voyage.pdf"
                );
                var lastDir = root.TryGetProperty("lastDirectory", out var dirProp) ? (dirProp.GetString() ?? string.Empty) : string.Empty;
                var dialogTitle = root.TryGetProperty("dialogTitle", out var titleProp) && !string.IsNullOrWhiteSpace(titleProp.GetString())
                    ? titleProp.GetString()!
                    : "Enregistrer le carnet de voyage en PDF — Cap & Escales";

                if (IsDisposed || !IsHandleCreated) return;

                BeginInvoke(new Action(async () =>
                {
                    try
                    {
                        using var dialog = new SaveFileDialog
                        {
                            Title = dialogTitle,
                            Filter = "Document PDF (*.pdf)|*.pdf|Tous les fichiers (*.*)|*.*",
                            DefaultExt = "pdf",
                            AddExtension = true,
                            OverwritePrompt = true,
                            FileName = suggestedName,
                            InitialDirectory = (!string.IsNullOrWhiteSpace(lastDir) && Directory.Exists(lastDir))
                                ? lastDir
                                : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
                        };

                        if (dialog.ShowDialog(this) == DialogResult.OK)
                        {
                            var printSettings = core.Environment.CreatePrintSettings();
                            printSettings.Orientation = CoreWebView2PrintOrientation.Portrait;
                            printSettings.ShouldPrintBackgrounds = true;
                            printSettings.ShouldPrintHeaderAndFooter = false;
                            printSettings.ScaleFactor = 1.0;
                            printSettings.PageWidth = 8.27;
                            printSettings.PageHeight = 11.69;
                            printSettings.MarginTop = 0.78;
                            printSettings.MarginBottom = 0.78;
                            printSettings.MarginLeft = 0.78;
                            printSettings.MarginRight = 0.78;

                            var prevBg = _webView.DefaultBackgroundColor;
                            bool pdfOk;
                            try
                            {
                                _webView.DefaultBackgroundColor = Color.White;
                                pdfOk = await core.PrintToPdfAsync(dialog.FileName, printSettings);
                            }
                            finally
                            {
                                _webView.DefaultBackgroundColor = prevBg;
                            }
                            if (pdfOk)
                            {
                                try
                                {
                                    Process.Start(new ProcessStartInfo(dialog.FileName) { UseShellExecute = true });
                                }
                                catch
                                {
                                    // Ignore si le lecteur PDF ne peut pas être lancé
                                }
                            }
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "save_pdf_file_result",
                                requestId,
                                ok = pdfOk,
                                canceled = false,
                                filePath = dialog.FileName,
                                fileName = Path.GetFileName(dialog.FileName),
                                directory = Path.GetDirectoryName(dialog.FileName) ?? string.Empty,
                                error = pdfOk ? null : "Échec de la génération du document PDF."
                            }));
                        }
                        else
                        {
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                            {
                                type = "save_pdf_file_result",
                                requestId,
                                ok = false,
                                canceled = true
                            }));
                        }
                    }
                    catch (Exception ex)
                    {
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "save_pdf_file_result",
                            requestId,
                            ok = false,
                            canceled = false,
                            error = ex.Message
                        }));
                    }
                }));
                return;
            }

            if (msgType == "toggle_app_fullscreen")
            {
                bool? explicitState = root.TryGetProperty("enable", out var enProp) && (enProp.ValueKind == JsonValueKind.True || enProp.ValueKind == JsonValueKind.False)
                    ? enProp.GetBoolean()
                    : null;
                if (!IsDisposed && IsHandleCreated)
                {
                    BeginInvoke(new Action(() => SetAppFullscreen(explicitState ?? !_isAppFullscreen, core)));
                }
                return;
            }

            if (msgType == "check_app_update")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? reqIdProp.GetString() ?? string.Empty : string.Empty;
                await HandleCheckAppUpdateAsync(core, requestId);
                return;
            }

            if (msgType == "install_app_update")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? reqIdProp.GetString() ?? string.Empty : string.Empty;
                var downloadUrl = root.TryGetProperty("downloadUrl", out var dlProp) ? dlProp.GetString() ?? string.Empty : string.Empty;
                var releaseUrl = root.TryGetProperty("releaseUrl", out var relProp) ? relProp.GetString() ?? string.Empty : string.Empty;
                await HandleInstallAppUpdateAsync(core, requestId, downloadUrl, releaseUrl);
                return;
            }

            if (msgType == "check_urls_batch")
            {
                requestId = root.TryGetProperty("requestId", out var reqIdProp) ? reqIdProp.GetString() ?? string.Empty : string.Empty;
                var urlList = new List<string>();
                if (root.TryGetProperty("urls", out var urlsProp) && urlsProp.ValueKind == JsonValueKind.Array)
                {
                    foreach (var item in urlsProp.EnumerateArray())
                    {
                        var u = item.GetString();
                        if (!string.IsNullOrWhiteSpace(u) && urlList.Count < 40)
                        {
                            urlList.Add(u.Trim());
                        }
                    }
                }
                await HandleCheckUrlsBatchAsync(core, requestId, urlList);
                return;
            }

            if (msgType != "http_proxy")
            {
                return;
            }

            requestId = root.TryGetProperty("id", out var idProp) ? idProp.GetString() ?? string.Empty : string.Empty;
            var urlStr = root.TryGetProperty("url", out var urlProp) ? urlProp.GetString() : null;
            var methodStr = root.TryGetProperty("method", out var mProp) ? (mProp.GetString() ?? "GET") : "GET";

            if (string.IsNullOrWhiteSpace(urlStr) ||
                !Uri.TryCreate(urlStr, UriKind.Absolute, out var uri) ||
                uri.Scheme != Uri.UriSchemeHttps ||
                !AllowedProxyHosts.Contains(uri.Host))
            {
                PostProxyResponse(core, requestId, false, 403, "", "Hôte non autorisé par le bridge HTTP local.");
                return;
            }

            using var req = new HttpRequestMessage(new HttpMethod(methodStr.ToUpperInvariant()), uri);

            if (root.TryGetProperty("headers", out var headersProp) && headersProp.ValueKind == JsonValueKind.Object)
            {
                foreach (var prop in headersProp.EnumerateObject())
                {
                    var name = prop.Name;
                    var val = prop.Value.GetString() ?? string.Empty;
                    if (name.Equals("Content-Type", StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }
                    if (name.Equals("Accept", StringComparison.OrdinalIgnoreCase))
                    {
                        req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue(val));
                    }
                    else
                    {
                        req.Headers.TryAddWithoutValidation(name, val);
                    }
                }
            }

            if (root.TryGetProperty("body", out var bodyProp) && bodyProp.ValueKind == JsonValueKind.String)
            {
                var bodyStr = bodyProp.GetString();
                if (bodyStr is not null)
                {
                    req.Content = new StringContent(bodyStr, Encoding.UTF8, "application/json");
                }
            }

            using var resp = await SharedHttpClient.SendAsync(req);
            var respText = await resp.Content.ReadAsStringAsync();

            PostProxyResponse(core, requestId, resp.IsSuccessStatusCode, (int)resp.StatusCode, respText, null);
        }
        catch (Exception ex)
        {
            PostProxyResponse(core, requestId, false, 0, "", ex.Message);
        }
    }

    private void PostHostCapabilities(CoreWebView2 core)
    {
        try
        {
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
            {
                type = "host_capabilities",
                fileDialogs = true,
                htmlSave = true,
                openFileAction = true,
                binarySave = true,
                pdfExport = true,
                folderPicker = true,
                openFolder = true,
                appUpdate = true,
                dpapiAvailable = true,
                manualPath = _userManualPath,
                version = "2.12.6"
            }));
        }
        catch
        {
            // Ignore si la WebView est déjà fermée
        }
    }

    private static int CompareSemVer(string? a, string? b)
    {
        static int[] ParseParts(string? s)
        {
            if (string.IsNullOrWhiteSpace(s)) return new[] { 0, 0, 0 };
            var clean = s.Trim().TrimStart('v', 'V').Split('-', '+')[0];
            var segs = clean.Split('.');
            var res = new int[3];
            for (var i = 0; i < 3 && i < segs.Length; i++)
            {
                int.TryParse(segs[i], out res[i]);
            }
            return res;
        }
        var pa = ParseParts(a);
        var pb = ParseParts(b);
        for (var i = 0; i < 3; i++)
        {
            if (pa[i] != pb[i]) return pa[i].CompareTo(pb[i]);
        }
        return 0;
    }

    private void SetAppFullscreen(bool enable, CoreWebView2? core = null)
    {
        if (enable == _isAppFullscreen) return;
        if (enable)
        {
            _prevBorderStyle = FormBorderStyle;
            _prevWindowState = WindowState;
            _prevBounds = Bounds;
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Normal;
            WindowState = FormWindowState.Maximized;
            _isAppFullscreen = true;
        }
        else
        {
            FormBorderStyle = _prevBorderStyle;
            WindowState = _prevWindowState;
            if (_prevWindowState == FormWindowState.Normal && _prevBounds.Width > 200 && _prevBounds.Height > 200)
            {
                Bounds = _prevBounds;
            }
            _isAppFullscreen = false;
        }
        core?.PostWebMessageAsJson(JsonSerializer.Serialize(new
        {
            type = "app_fullscreen_state",
            isFullscreen = _isAppFullscreen
        }));
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (keyData == Keys.F11)
        {
            SetAppFullscreen(!_isAppFullscreen, _webView.CoreWebView2);
            return true;
        }
        if (keyData == Keys.Escape && _isAppFullscreen)
        {
            SetAppFullscreen(false, _webView.CoreWebView2);
            return true;
        }
        return base.ProcessCmdKey(ref msg, keyData);
    }

    private async Task HandleCheckAppUpdateAsync(CoreWebView2 core, string requestId)
    {
        const string currentVersion = "2.12.13";
        const string webLatestUrl = "https://github.com/adon-lab/cap_escales_windows/releases/latest";
        const string apiLatestUrl = "https://api.github.com/repos/adon-lab/cap_escales_windows/releases/latest";
        try
        {
            // Interroge d'abord github.com/releases/latest (~300 ms, sans rate-limit HTTP 403)
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            using var req = new HttpRequestMessage(HttpMethod.Get, webLatestUrl);
            req.Headers.UserAgent.ParseAdd($"CapEtEscales-Windows/{currentVersion}");
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));

            using var resp = await SharedHttpClient.SendAsync(req, cts.Token);
            if (resp.StatusCode == System.Net.HttpStatusCode.NotFound)
            {
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                {
                    type = "check_app_update_result",
                    requestId,
                    ok = true,
                    currentVersion,
                    latestVersion = currentVersion,
                    updateAvailable = false,
                    noReleaseYet = true
                }));
                return;
            }

            var bodyText = await resp.Content.ReadAsStringAsync(cts.Token);
            if (!resp.IsSuccessStatusCode)
            {
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                {
                    type = "check_app_update_result",
                    requestId,
                    ok = false,
                    currentVersion,
                    error = $"HTTP {(int)resp.StatusCode}"
                }));
                return;
            }

            var tagName = string.Empty;
            try
            {
                using var doc = JsonDocument.Parse(bodyText);
                if (doc.RootElement.TryGetProperty("tag_name", out var tagProp))
                {
                    tagName = tagProp.GetString() ?? string.Empty;
                }
            }
            catch
            {
                // Fallback sur l'URL finale /releases/tag/vX.Y.Z si la réponse n'est pas JSON
            }

            if (string.IsNullOrWhiteSpace(tagName))
            {
                var finalUri = resp.RequestMessage?.RequestUri?.ToString() ?? string.Empty;
                const string marker = "/releases/tag/";
                var idx = finalUri.IndexOf(marker, StringComparison.OrdinalIgnoreCase);
                if (idx >= 0)
                {
                    tagName = finalUri[(idx + marker.Length)..].Trim('/');
                }
            }

            if (string.IsNullOrWhiteSpace(tagName))
            {
                tagName = "v" + currentVersion;
            }

            var latestVersion = tagName.TrimStart('v', 'V');
            var releaseUrl = $"https://github.com/adon-lab/cap_escales_windows/releases/tag/{tagName}";
            var updateAvailable = CompareSemVer(latestVersion, currentVersion) > 0;
            var dynamicAssetName = string.Empty;
            var dynamicDownloadUrl = string.Empty;

            // Uniquement si une mise à jour existe, tente brièvement (3 s) de lire le nom exact d'asset via l'API GitHub
            if (updateAvailable)
            {
                try
                {
                    using var apiCts = new CancellationTokenSource(TimeSpan.FromSeconds(3));
                    using var apiReq = new HttpRequestMessage(HttpMethod.Get, apiLatestUrl);
                    apiReq.Headers.UserAgent.ParseAdd($"CapEtEscales-Windows/{currentVersion}");
                    apiReq.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
                    using var apiResp = await SharedHttpClient.SendAsync(apiReq, apiCts.Token);
                    if (apiResp.IsSuccessStatusCode)
                    {
                        var apiBody = await apiResp.Content.ReadAsStringAsync(apiCts.Token);
                        using var apiDoc = JsonDocument.Parse(apiBody);
                        if (apiDoc.RootElement.TryGetProperty("assets", out var assetsProp) && assetsProp.ValueKind == JsonValueKind.Array)
                        {
                            foreach (var asset in assetsProp.EnumerateArray())
                            {
                                var name = asset.TryGetProperty("name", out var nProp) ? (nProp.GetString() ?? string.Empty) : string.Empty;
                                var url = asset.TryGetProperty("browser_download_url", out var uProp) ? (uProp.GetString() ?? string.Empty) : string.Empty;
                                if (name.StartsWith("CapEtEscale-portable-", StringComparison.OrdinalIgnoreCase) &&
                                    name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) &&
                                    !string.IsNullOrWhiteSpace(url))
                                {
                                    dynamicAssetName = name;
                                    dynamicDownloadUrl = url;
                                    break;
                                }
                            }
                        }
                    }
                }
                catch
                {
                    // Repli silencieux sur le nom standardisé CapEtEscale-portable-{tagName}.exe
                }
            }

            var assetName = !string.IsNullOrWhiteSpace(dynamicAssetName) ? dynamicAssetName : $"CapEtEscale-portable-{tagName}.exe";
            var downloadUrl = !string.IsNullOrWhiteSpace(dynamicDownloadUrl)
                ? dynamicDownloadUrl
                : $"https://github.com/adon-lab/cap_escales_windows/releases/download/{tagName}/{assetName}";

            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
            {
                type = "check_app_update_result",
                requestId,
                ok = true,
                currentVersion,
                latestVersion,
                updateAvailable,
                releaseUrl,
                downloadUrl,
                assetName,
                releaseNotes = string.Empty
            }));
        }
        catch (Exception ex)
        {
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
            {
                type = "check_app_update_result",
                requestId,
                ok = false,
                currentVersion,
                error = ex.Message
            }));
        }
    }

    private async Task HandleInstallAppUpdateAsync(CoreWebView2 core, string requestId, string downloadUrl, string releaseUrl)
    {
        try
        {
            static bool IsAllowedGitHubUrl(string url) =>
                !string.IsNullOrWhiteSpace(url) &&
                (url.StartsWith("https://github.com/adon-lab/cap_escales_windows/", StringComparison.OrdinalIgnoreCase) ||
                 url.StartsWith("https://objects.githubusercontent.com/", StringComparison.OrdinalIgnoreCase));

            if (string.IsNullOrWhiteSpace(downloadUrl))
            {
                var targetPage = IsAllowedGitHubUrl(releaseUrl)
                    ? releaseUrl
                    : "https://github.com/adon-lab/cap_escales_windows/releases";
                Process.Start(new ProcessStartInfo(targetPage) { UseShellExecute = true });
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                {
                    type = "install_app_update_result",
                    requestId,
                    ok = true,
                    openedBrowser = true
                }));
                return;
            }

            if (!IsAllowedGitHubUrl(downloadUrl))
            {
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                {
                    type = "install_app_update_result",
                    requestId,
                    ok = false,
                    error = "URL de téléchargement non autorisée."
                }));
                return;
            }

            var currentExe = Environment.ProcessPath;
            if (string.IsNullOrWhiteSpace(currentExe) || !File.Exists(currentExe))
            {
                throw new InvalidOperationException("Chemin de l'exécutable introuvable.");
            }

            // Vérifie que le dossier de l'exécutable est inscriptible (sinon ex: Program Files -> ouvrir la release GitHub)
            var exeDir = Path.GetDirectoryName(currentExe) ?? AppContext.BaseDirectory;
            var dirWritable = false;
            try
            {
                var probe = Path.Combine(exeDir, $".update_write_test_{Guid.NewGuid():N}");
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
                dirWritable = true;
            }
            catch
            {
                dirWritable = false;
            }

            if (!dirWritable)
            {
                var targetPage = IsAllowedGitHubUrl(releaseUrl)
                    ? releaseUrl
                    : "https://github.com/adon-lab/cap_escales_windows/releases";
                Process.Start(new ProcessStartInfo(targetPage) { UseShellExecute = true });
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                {
                    type = "install_app_update_result",
                    requestId,
                    ok = true,
                    openedBrowser = true,
                    readOnlyDir = true
                }));
                return;
            }

            var tempExe = currentExe + ".new";
            using (var dlClient = new HttpClient { Timeout = TimeSpan.FromMinutes(5) })
            {
                dlClient.DefaultRequestHeaders.UserAgent.ParseAdd("CapEtEscales-Windows/2.12.13");
                using var resp = await dlClient.GetAsync(downloadUrl, HttpCompletionOption.ResponseHeadersRead);
                resp.EnsureSuccessStatusCode();
                await using var src = await resp.Content.ReadAsStreamAsync();
                await using var dst = new FileStream(tempExe, FileMode.Create, FileAccess.Write, FileShare.None);
                await src.CopyToAsync(dst);
            }

            // Vérifie l'empreinte SHA-256 publiée avec la release avant de remplacer l'exécutable
            var shaUrl = downloadUrl + ".sha256";
            var integrityOk = false;
            try
            {
                using var shaClient = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
                shaClient.DefaultRequestHeaders.UserAgent.ParseAdd("CapEtEscales-Windows/2.12.13");
                var shaText = await shaClient.GetStringAsync(shaUrl);
                var expectedHash = shaText.Split(new[] { ' ', '\t', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries).FirstOrDefault()?.Trim() ?? string.Empty;
                if (expectedHash.Length == 64)
                {
                    await using var fs = File.OpenRead(tempExe);
                    var actualBytes = await SHA256.HashDataAsync(fs);
                    var actualHash = Convert.ToHexString(actualBytes);
                    integrityOk = string.Equals(expectedHash, actualHash, StringComparison.OrdinalIgnoreCase);
                }
            }
            catch
            {
                integrityOk = false;
            }

            if (!integrityOk)
            {
                try { if (File.Exists(tempExe)) File.Delete(tempExe); } catch { }
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                {
                    type = "install_app_update_result",
                    requestId,
                    ok = false,
                    error = "Vérification d'intégrité échouée (fichier .sha256 absent ou empreinte différente)"
                }));
                return;
            }

            // Boucle de nouvelle tentative (30 essais espacés de 1s) sans relancer l'ancienne version en boucle en cas d'échec
            var scriptPath = Path.Combine(Path.GetTempPath(), $"cap_update_{Guid.NewGuid():N}.cmd");
            var scriptBody =
                "@echo off\r\n" +
                "setlocal\r\n" +
                "for /L %%i in (1,1,30) do (\r\n" +
                "  timeout /t 1 /nobreak >nul\r\n" +
                $"  move /Y \"{tempExe}\" \"{currentExe}\" >nul 2>&1\r\n" +
                "  if not errorlevel 1 (\r\n" +
                $"    start \"\" \"{currentExe}\"\r\n" +
                "    del \"%~f0\" >nul 2>&1\r\n" +
                "    exit /b 0\r\n" +
                "  )\r\n" +
                ")\r\n" +
                "echo Echec du remplacement automatique de CapEtEscales.exe. Le fichier .new a ete conserve.\r\n" +
                "pause\r\n" +
                "exit /b 1\r\n";
            await File.WriteAllTextAsync(scriptPath, scriptBody, Encoding.Default);

            Process.Start(new ProcessStartInfo("cmd.exe", $"/c \"{scriptPath}\"")
            {
                UseShellExecute = false,
                CreateNoWindow = true
            });

            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
            {
                type = "install_app_update_result",
                requestId,
                ok = true,
                restarting = true
            }));

            _allowCloseWithoutPrompt = true;
            BeginInvoke(() => Close());
        }
        catch (Exception ex)
        {
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
            {
                type = "install_app_update_result",
                requestId,
                ok = false,
                error = ex.Message
            }));
        }
    }

    private static async Task HandleCheckUrlsBatchAsync(CoreWebView2 core, string requestId, List<string> urls)
    {
        var results = new System.Collections.Concurrent.ConcurrentDictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        using var checkClient = new HttpClient { Timeout = TimeSpan.FromSeconds(6) };
        checkClient.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) CapEtEscales/2.12.13");
        using var sem = new SemaphoreSlim(6);

        var tasks = urls.Distinct(StringComparer.OrdinalIgnoreCase).Take(40).Select(async url =>
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
                (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            {
                results[url] = "dead";
                return;
            }
            await sem.WaitAsync();
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Head, uri);
                using var resp = await checkClient.SendAsync(req, HttpCompletionOption.ResponseHeadersRead);
                var code = (int)resp.StatusCode;
                if (code == 405)
                {
                    using var getReq = new HttpRequestMessage(HttpMethod.Get, uri);
                    using var getResp = await checkClient.SendAsync(getReq, HttpCompletionOption.ResponseHeadersRead);
                    code = (int)getResp.StatusCode;
                }
                if (code >= 200 && code < 400)
                {
                    results[url] = "ok";
                }
                else if (code == 404 || code == 410)
                {
                    results[url] = "dead";
                }
                else
                {
                    results[url] = "unverified";
                }
            }
            catch (HttpRequestException hre) when (hre.InnerException is System.Net.Sockets.SocketException se && se.SocketErrorCode == System.Net.Sockets.SocketError.HostNotFound)
            {
                results[url] = "dead";
            }
            catch
            {
                results[url] = "unverified";
            }
            finally
            {
                sem.Release();
            }
        });

        await Task.WhenAll(tasks);
        core.PostWebMessageAsJson(JsonSerializer.Serialize(new
        {
            type = "check_urls_batch_result",
            requestId,
            ok = true,
            results
        }));
    }

    private static string EnsureUserManualDocxNextToExecutable()
    {
        const string resourceName = "Manuel_Utilisateur_Cap_et_Escales.docx";
        var asm = Assembly.GetExecutingAssembly();

        byte[]? embeddedBytes = null;
        try
        {
            using var stream = asm.GetManifestResourceStream(resourceName);
            if (stream is not null)
            {
                using var ms = new MemoryStream();
                stream.CopyTo(ms);
                embeddedBytes = ms.ToArray();
            }
        }
        catch
        {
            embeddedBytes = null;
        }

        string TryWriteManual(string targetPath)
        {
            if (embeddedBytes is null || embeddedBytes.Length == 0)
            {
                return File.Exists(targetPath) ? targetPath : string.Empty;
            }

            var needsWrite = !File.Exists(targetPath);
            if (!needsWrite)
            {
                try
                {
                    var diskBytes = File.ReadAllBytes(targetPath);
                    needsWrite = !diskBytes.AsSpan().SequenceEqual(embeddedBytes);
                }
                catch
                {
                    needsWrite = true;
                }
            }

            if (needsWrite)
            {
                var dir = Path.GetDirectoryName(targetPath);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                File.WriteAllBytes(targetPath, embeddedBytes);
            }
            return targetPath;
        }

        var primaryPath = Path.Combine(AppContext.BaseDirectory, resourceName);
        try
        {
            return TryWriteManual(primaryPath);
        }
        catch
        {
            try
            {
                var fallbackPath = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "CapEtEscales",
                    resourceName
                );
                return TryWriteManual(fallbackPath);
            }
            catch
            {
                return File.Exists(primaryPath) ? primaryPath : string.Empty;
            }
        }
    }

    private static string SanitizeWindowsFileName(string? name, string fallback)
    {
        var raw = string.IsNullOrWhiteSpace(name) ? fallback : name.Trim();
        var invalid = Path.GetInvalidFileNameChars();
        var cleaned = new string(raw.Select(ch => invalid.Contains(ch) ? '_' : ch).ToArray()).Trim();
        return string.IsNullOrWhiteSpace(cleaned) ? fallback : cleaned;
    }

    private static void PostProxyResponse(
        CoreWebView2 core,
        string id,
        bool ok,
        int status,
        string body,
        string? error)
    {
        var payload = JsonSerializer.Serialize(new
        {
            type = "http_proxy_response",
            id,
            ok,
            status,
            body,
            error
        });

        core.PostWebMessageAsJson(payload);
    }

    private void LoadWindowIcon()
    {
        try
        {
            var iconPath = Path.Combine(AppContext.BaseDirectory, "assets", "app.ico");
            if (File.Exists(iconPath))
            {
                Icon = new Icon(iconPath);
                return;
            }

            var asm = Assembly.GetExecutingAssembly();
            using var iconStream = asm.GetManifestResourceStream("assets/app.ico");
            if (iconStream is not null)
            {
                Icon = new Icon(iconStream);
                return;
            }

            if (!string.IsNullOrWhiteSpace(Environment.ProcessPath) && File.Exists(Environment.ProcessPath))
            {
                Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath);
            }
        }
        catch
        {
            // Ignore une éventuelle erreur de lecture d'icône
        }
    }

    private static string ResolveUserDataDir(bool isStandalonePortable)
    {
        // En mode exécutable portable autonome, stocke les données (voyages, réglages, historique)
        // juste à côté du .exe dans "CapEtEscales_Data" si le dossier est accessible en écriture.
        if (isStandalonePortable)
        {
            var portableData = Path.Combine(AppContext.BaseDirectory, "CapEtEscales_Data");
            try
            {
                Directory.CreateDirectory(portableData);
                var probe = Path.Combine(portableData, ".write_test");
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
                return portableData;
            }
            catch
            {
                // Repli propre vers %LocalAppData% si lancé depuis un dossier en lecture seule
            }
        }

        return Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "CapEtEscales",
            "WebView2"
        );
    }

    private static (string? Path, bool IsStandalonePortable) ResolveWwwrootPath()
    {
        // 1. Si un dossier wwwroot est présent à côté de l'exécutable (mode développement / App), on l'utilise directement
        var localWwwroot = Path.Combine(AppContext.BaseDirectory, "wwwroot");
        if (Directory.Exists(localWwwroot) && File.Exists(Path.Combine(localWwwroot, "index.html")))
        {
            return (localWwwroot, false);
        }

        // 2. Sinon (mode exécutable portable unique), on extrait les ressources embarquées vers un cache local rapide
        var extracted = ExtractEmbeddedWwwroot();
        if (extracted is not null)
        {
            return (extracted, true);
        }

        var cwdWwwroot = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
        if (Directory.Exists(cwdWwwroot) && File.Exists(Path.Combine(cwdWwwroot, "index.html")))
        {
            return (cwdWwwroot, false);
        }

        return (null, false);
    }

    private static string? ExtractEmbeddedWwwroot()
    {
        var asm = Assembly.GetExecutingAssembly();
        var resourceNames = asm.GetManifestResourceNames()
            .Where(n => n.StartsWith("wwwroot/", StringComparison.OrdinalIgnoreCase))
            .ToArray();

        if (resourceNames.Length == 0)
        {
            return null;
        }

        var exeStamp = !string.IsNullOrWhiteSpace(Environment.ProcessPath) && File.Exists(Environment.ProcessPath)
            ? File.GetLastWriteTimeUtc(Environment.ProcessPath).Ticks.ToString("x")
            : asm.ManifestModule.ModuleVersionId.ToString("N");

        var targetRoot = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "CapEtEscales",
            "PortableCache",
            exeStamp
        );

        var markerFile = Path.Combine(targetRoot, ".ready");
        if (File.Exists(markerFile) && File.Exists(Path.Combine(targetRoot, "index.html")))
        {
            return targetRoot;
        }

        Directory.CreateDirectory(targetRoot);

        foreach (var resName in resourceNames)
        {
            var relPath = resName["wwwroot/".Length..]
                .Replace('\\', Path.DirectorySeparatorChar)
                .Replace('/', Path.DirectorySeparatorChar);
            var outPath = Path.Combine(targetRoot, relPath);
            var outDir = Path.GetDirectoryName(outPath);
            if (!string.IsNullOrEmpty(outDir))
            {
                Directory.CreateDirectory(outDir);
            }

            using var stream = asm.GetManifestResourceStream(resName);
            if (stream is null) continue;
            using var file = File.Create(outPath);
            stream.CopyTo(file);
        }

        File.WriteAllText(markerFile, DateTime.UtcNow.ToString("O"));
        return targetRoot;
    }

    private static bool IsExternalHttpUri(string? uriString)
    {
        if (string.IsNullOrWhiteSpace(uriString))
        {
            return false;
        }

        if (!Uri.TryCreate(uriString, UriKind.Absolute, out var uri))
        {
            return false;
        }

        var isHttp = uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps;
        return isHttp && !uri.Host.Equals(VirtualHostName, StringComparison.OrdinalIgnoreCase);
    }

    private static void OpenInSystemBrowser(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = url,
                UseShellExecute = true
            });
        }
        catch
        {
            // Ignore si le navigateur système ne peut être lancé
        }
    }
}
