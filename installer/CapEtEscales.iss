#ifndef AppVersion
  #define AppVersion "2.12.14"
#endif
#ifndef SourceExe
  #define SourceExe "..\Portable\CapEtEscales.exe"
#endif
#ifndef OutputDir
  #define OutputDir "..\Installer_Output"
#endif

[Setup]
AppId={{8E9A74B1-4F3C-4B8E-9C12-5A6D7E8F9012}
AppName=Cap & Escales
AppVersion={#AppVersion}
AppVerName=Cap & Escales v{#AppVersion}
AppPublisher=Arnaud Donne
AppPublisherURL=https://github.com/adon-lab/cap_escales_windows
AppSupportURL=https://github.com/adon-lab/cap_escales_windows/releases
AppUpdatesURL=https://github.com/adon-lab/cap_escales_windows/releases
DefaultDirName={autopf}\CapEtEscales
DefaultGroupName=Cap et Escales
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir={#OutputDir}
OutputBaseFilename=CapEtEscales-Setup-v{#AppVersion}
SetupIconFile=..\assets\app.ico
UninstallDisplayIcon={app}\CapEtEscales.exe
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
VersionInfoVersion={#AppVersion}.0
VersionInfoCompany=Arnaud Donne
VersionInfoDescription=Installateur Cap & Escales
VersionInfoProductName=Cap & Escales
VersionInfoCopyright=© 2026 Arnaud Donne

[Languages]
Name: "french"; MessagesFile: "compiler:Languages\French.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SourceExe}"; DestDir: "{app}"; DestName: "CapEtEscales.exe"; Flags: ignoreversion

[Icons]
Name: "{group}\Cap & Escales"; Filename: "{app}\CapEtEscales.exe"
Name: "{group}\{cm:UninstallProgram,Cap & Escales}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Cap & Escales"; Filename: "{app}\CapEtEscales.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\CapEtEscales.exe"; Description: "{cm:LaunchProgram,Cap & Escales}"; Flags: nowait postinstall skipifsilent
