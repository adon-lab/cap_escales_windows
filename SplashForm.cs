using System.Drawing.Drawing2D;
using System.Drawing.Text;
using Timer = System.Windows.Forms.Timer;

namespace CapEtEscales;

/// <summary>
/// Splash screen natif sans bordure, dessiné en GDI+ vectoriel haute netteté,
/// affiché au lancement de la version portable pendant l'initialisation de WebView2.
/// </summary>
public sealed class SplashForm : Form
{
    private readonly Timer _animTimer;
    private readonly DateTime _shownAtUtc;
    private double _targetProgress = 0.15;
    private double _displayProgress = 0.04;
    private float _shimmerPhase = 0f;
    private string _statusText = "Démarrage de la version portable…";
    private bool _closingWithFade;
    private bool _fadeInDone;

    private static readonly string[] FeaturePills =
    [
        "Itinéraires & Carte",
        "Multi-IA gratuit",
        "Vols temps réel",
        "Éco-responsable"
    ];

    public SplashForm()
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterScreen;
        Width = 640;
        Height = 372;
        ShowInTaskbar = false;
        TopMost = true;
        DoubleBuffered = true;
        BackColor = Color.FromArgb(4, 38, 56);
        Opacity = 0.0;
        _shownAtUtc = DateTime.UtcNow;

        ApplyRoundedRegion(24);

        _animTimer = new Timer { Interval = 16 };
        _animTimer.Tick += (_, _) => OnAnimationTick();
        _animTimer.Start();
    }

    public TimeSpan Elapsed => DateTime.UtcNow - _shownAtUtc;

    public void UpdateProgress(string statusText, double progress)
    {
        if (IsDisposed) return;
        if (InvokeRequired)
        {
            BeginInvoke(() => UpdateProgress(statusText, progress));
            return;
        }
        _statusText = statusText;
        _targetProgress = Math.Clamp(progress, 0.05, 1.0);
        Invalidate();
    }

    public void FadeOutAndClose()
    {
        if (IsDisposed) return;
        if (InvokeRequired)
        {
            BeginInvoke(FadeOutAndClose);
            return;
        }
        _targetProgress = 1.0;
        _displayProgress = 1.0;
        _statusText = "Prêt ! Ouverture de Cap & Escales…";
        _closingWithFade = true;
        Invalidate();
    }

    private void OnAnimationTick()
    {
        if (IsDisposed) return;

        if (!_closingWithFade && !_fadeInDone)
        {
            Opacity = Math.Min(1.0, Opacity + 0.09);
            if (Opacity >= 0.99)
            {
                Opacity = 1.0;
                _fadeInDone = true;
            }
        }
        else if (_closingWithFade)
        {
            Opacity = Math.Max(0.0, Opacity - 0.08);
            if (Opacity <= 0.02)
            {
                _animTimer.Stop();
                Close();
                return;
            }
        }

        // Lissage fluide de la barre de progression + reflet animé
        _displayProgress += (_targetProgress - _displayProgress) * 0.12;
        _shimmerPhase = (_shimmerPhase + 0.032f) % 1.4f;
        Invalidate();
    }

    private void ApplyRoundedRegion(int radius)
    {
        using var path = CreateRoundedRectPath(new Rectangle(0, 0, Width, Height), radius);
        Region = new Region(path);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;

        var bounds = new Rectangle(0, 0, Width, Height);

        // 1. Fond dégradé océan profond -> bleu lagon
        using (var bgBrush = new LinearGradientBrush(
                   new Point(0, 0),
                   new Point(Width, Height),
                   Color.FromArgb(3, 32, 48),
                   Color.FromArgb(9, 98, 134)))
        {
            var blend = new ColorBlend(3)
            {
                Colors =
                [
                    Color.FromArgb(3, 30, 46),
                    Color.FromArgb(6, 68, 98),
                    Color.FromArgb(12, 108, 136)
                ],
                Positions = [0f, 0.56f, 1f]
            };
            bgBrush.InterpolationColors = blend;
            g.FillRectangle(bgBrush, bounds);
        }

        // 2. Halo corail doux en haut à droite + halo lagon en bas à gauche
        DrawRadialGlow(g, new Rectangle(Width - 250, -110, 360, 360), Color.FromArgb(72, 232, 106, 80));
        DrawRadialGlow(g, new Rectangle(-120, Height - 210, 340, 340), Color.FromArgb(60, 31, 168, 136));

        // 3. Arcs cartographiques / méridiens subtils en arrière-plan
        using (var arcPen = new Pen(Color.FromArgb(26, 255, 255, 255), 1.2f))
        {
            g.DrawArc(arcPen, Width - 260, -90, 380, 380, 80, 200);
            g.DrawArc(arcPen, Width - 210, -40, 280, 280, 80, 200);
            g.DrawArc(arcPen, Width - 160, 10, 180, 180, 80, 200);
        }

        // 4. Ligne de vol stylisée en pointillés vers le logo
        using (var routePen = new Pen(Color.FromArgb(46, 232, 106, 80), 1.6f) { DashStyle = DashStyle.Dash })
        {
            g.DrawBezier(routePen, 410, 210, 470, 145, 530, 155, 588, 92);
        }
        using (var dotBrush = new SolidBrush(Color.FromArgb(220, 232, 106, 80)))
        {
            g.FillEllipse(dotBrush, 584, 88, 8, 8);
        }

        // 5. Emblème boussole vectorielle Cap & Escales (à gauche)
        DrawCompassLogo(g, 42, 46, 76);

        // 6. Badge "VERSION PORTABLE • WINDOWS 64 BITS"
        DrawPill(
            g,
            "VERSION PORTABLE v1.8.0  •  100 % AUTONOME",
            new PointF(138, 48),
            new Font("Segoe UI", 8.2F, FontStyle.Bold),
            Color.FromArgb(44, 255, 255, 255),
            Color.FromArgb(90, 255, 255, 255),
            Color.FromArgb(236, 248, 253)
        );

        // 7. Titre principal & sous-titre
        using (var titleFont = new Font("Segoe UI", 27F, FontStyle.Bold))
        using (var titleBrush = new SolidBrush(Color.White))
        {
            g.DrawString("Cap & Escales", titleFont, titleBrush, 134, 72);
        }

        using (var subFont = new Font("Segoe UI", 10.5F, FontStyle.Regular))
        using (var subBrush = new SolidBrush(Color.FromArgb(204, 231, 244)))
        {
            g.DrawString("Planificateur de vacances sur mesure, multi-IA & transports", subFont, subBrush, 138, 121);
        }

        // 8. Quatre pastilles fonctionnelles alignées
        using (var pillFont = new Font("Segoe UI", 8.4F, FontStyle.Bold))
        {
            float px = 42f;
            const float py = 178f;
            foreach (var label in FeaturePills)
            {
                var w = DrawPill(
                    g,
                    label,
                    new PointF(px, py),
                    pillFont,
                    Color.FromArgb(28, 255, 255, 255),
                    Color.FromArgb(62, 255, 255, 255),
                    Color.FromArgb(234, 247, 252)
                );
                px += w + 8f;
            }
        }

        // 9. Carte de progression translucide
        var progressCard = new Rectangle(42, 232, Width - 84, 72);
        using (var cardPath = CreateRoundedRectPath(progressCard, 12))
        using (var cardBrush = new SolidBrush(Color.FromArgb(30, 0, 18, 30)))
        using (var cardBorder = new Pen(Color.FromArgb(48, 255, 255, 255), 1f))
        {
            g.FillPath(cardBrush, cardPath);
            g.DrawPath(cardBorder, cardPath);
        }

        using (var statusFont = new Font("Segoe UI", 9.2F, FontStyle.Regular))
        using (var statusBrush = new SolidBrush(Color.FromArgb(228, 242, 248)))
        using (var pctFont = new Font("Segoe UI", 9.0F, FontStyle.Bold))
        using (var pctBrush = new SolidBrush(Color.FromArgb(255, 173, 152)))
        {
            g.DrawString(_statusText, statusFont, statusBrush, 58, 246);
            var pctText = $"{Math.Clamp((int)Math.Round(_displayProgress * 100), 1, 100)} %";
            var pctSize = g.MeasureString(pctText, pctFont);
            g.DrawString(pctText, pctFont, pctBrush, Width - 58 - pctSize.Width, 246);
        }

        // Piste de barre de progression
        var trackRect = new Rectangle(58, 276, Width - 116, 10);
        using (var trackPath = CreateRoundedRectPath(trackRect, 5))
        using (var trackBrush = new SolidBrush(Color.FromArgb(46, 255, 255, 255)))
        {
            g.FillPath(trackBrush, trackPath);
        }

        var fillWidth = Math.Max(16, (int)Math.Round(trackRect.Width * Math.Clamp(_displayProgress, 0.04, 1.0)));
        var fillRect = new Rectangle(trackRect.X, trackRect.Y, fillWidth, trackRect.Height);
        using (var fillPath = CreateRoundedRectPath(fillRect, 5))
        using (var fillBrush = new LinearGradientBrush(
                   new Point(trackRect.Left, trackRect.Top),
                   new Point(trackRect.Right, trackRect.Top),
                   Color.FromArgb(232, 106, 80),
                   Color.FromArgb(56, 214, 174)))
        {
            g.FillPath(fillBrush, fillPath);

            // Reflet animé discret qui glisse sur la barre
            var oldClip = g.Clip;
            g.SetClip(fillPath);
            var gleamX = trackRect.X + (int)((_shimmerPhase - 0.2f) * trackRect.Width);
            var gleamRect = new Rectangle(gleamX, trackRect.Y, 64, trackRect.Height);
            using var gleamBrush = new LinearGradientBrush(
                gleamRect,
                Color.FromArgb(0, 255, 255, 255),
                Color.FromArgb(135, 255, 255, 255),
                LinearGradientMode.Horizontal);
            var gleamBlend = new ColorBlend(3)
            {
                Colors =
                [
                    Color.FromArgb(0, 255, 255, 255),
                    Color.FromArgb(130, 255, 255, 255),
                    Color.FromArgb(0, 255, 255, 255)
                ],
                Positions = [0f, 0.5f, 1f]
            };
            gleamBrush.InterpolationColors = gleamBlend;
            g.FillRectangle(gleamBrush, gleamRect);
            g.Clip = oldClip;
        }

        // 10. Pied de page signature & confidentialité
        using (var footFont = new Font("Segoe UI", 8.5F, FontStyle.Regular))
        using (var footBrush = new SolidBrush(Color.FromArgb(165, 206, 224)))
        {
            g.DrawString("Conçu par Arnaud  •  © 2026 Arnaud", footFont, footBrush, 42, 326);
            const string rightNote = "100 % local  •  Sans installation";
            var sz = g.MeasureString(rightNote, footFont);
            g.DrawString(rightNote, footFont, footBrush, Width - 42 - sz.Width, 326);
        }

        // 11. Fine bordure lumineuse autour de la fenêtre arrondie
        using (var borderPath = CreateRoundedRectPath(new Rectangle(1, 1, Width - 3, Height - 3), 23))
        using (var borderPen = new Pen(Color.FromArgb(72, 165, 222, 245), 1.4f))
        {
            g.DrawPath(borderPen, borderPath);
        }
    }

    private static void DrawRadialGlow(Graphics g, Rectangle rect, Color centerColor)
    {
        using var path = new GraphicsPath();
        path.AddEllipse(rect);
        using var brush = new PathGradientBrush(path)
        {
            CenterColor = centerColor,
            SurroundColors = [Color.FromArgb(0, centerColor)]
        };
        g.FillPath(brush, path);
    }

    private static void DrawCompassLogo(Graphics g, int x, int y, int size)
    {
        var rect = new Rectangle(x, y, size, size);
        using (var bgPath = CreateRoundedRectPath(rect, 20))
        using (var bgBrush = new LinearGradientBrush(
                   new Point(x, y),
                   new Point(x + size, y + size),
                   Color.FromArgb(18, 133, 181),
                   Color.FromArgb(5, 62, 92)))
        using (var borderPen = new Pen(Color.FromArgb(115, 255, 255, 255), 1.5f))
        {
            g.FillPath(bgBrush, bgPath);
            g.DrawPath(borderPen, bgPath);
        }

        var cx = x + size / 2f;
        var cy = y + size / 2f;
        var ringR = size * 0.30f;

        using (var ringPen = new Pen(Color.FromArgb(238, 248, 245, 240), 2.4f))
        {
            g.DrawEllipse(ringPen, cx - ringR, cy - ringR, ringR * 2, ringR * 2);
        }

        // Aiguille Nord (corail)
        var north = new PointF[]
        {
            new(cx + ringR * 0.65f, cy - ringR * 0.65f),
            new(cx - ringR * 0.22f, cy - ringR * 0.22f),
            new(cx + ringR * 0.22f, cy + ringR * 0.22f)
        };
        using (var coralBrush = new SolidBrush(Color.FromArgb(232, 106, 80)))
        {
            g.FillPolygon(coralBrush, north);
        }

        // Aiguille Sud (sable blanc)
        var south = new PointF[]
        {
            new(cx - ringR * 0.65f, cy + ringR * 0.65f),
            new(cx - ringR * 0.22f, cy - ringR * 0.22f),
            new(cx + ringR * 0.22f, cy + ringR * 0.22f)
        };
        using (var lightBrush = new SolidBrush(Color.FromArgb(248, 245, 240)))
        {
            g.FillPolygon(lightBrush, south);
        }

        using (var centerBrush = new SolidBrush(Color.FromArgb(6, 78, 112)))
        {
            g.FillEllipse(centerBrush, cx - 3f, cy - 3f, 6f, 6f);
        }
    }

    private static float DrawPill(
        Graphics g,
        string text,
        PointF origin,
        Font font,
        Color fill,
        Color border,
        Color textColor)
    {
        var size = g.MeasureString(text, font);
        var w = size.Width + 18f;
        var h = size.Height + 7f;
        var rect = new Rectangle((int)origin.X, (int)origin.Y, (int)Math.Ceiling(w), (int)Math.Ceiling(h));

        using var path = CreateRoundedRectPath(rect, (int)(h / 2f));
        using var fillBrush = new SolidBrush(fill);
        using var borderPen = new Pen(border, 1f);
        using var txtBrush = new SolidBrush(textColor);

        g.FillPath(fillBrush, path);
        g.DrawPath(borderPen, path);
        g.DrawString(text, font, txtBrush, origin.X + 9f, origin.Y + 3.5f);
        return w;
    }

    private static GraphicsPath CreateRoundedRectPath(Rectangle bounds, int radius)
    {
        var d = Math.Max(2, radius * 2);
        var path = new GraphicsPath();
        path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
        path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
        path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
        path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _animTimer.Stop();
            _animTimer.Dispose();
        }
        base.Dispose(disposing);
    }
}
