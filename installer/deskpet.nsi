Unicode true
!define APPNAME "Desk Pet"
!define EXE "Desk Pet.exe"
!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\DeskPet"

Name "${APPNAME}"
OutFile "..\release\DeskPet-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\Desk Pet"
RequestExecutionLevel user
SetCompressor /SOLID lzma
Icon "icon.ico"
UninstallIcon "icon.ico"
BrandingText "Desk Pet ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Desk Pet"
VIAddVersionKey "FileDescription" "Desk Pet installer"
VIAddVersionKey "FileVersion" "${VERSION}"

!include "MUI2.nsh"
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEPAGE_TITLE "Desk Pet"
!define MUI_WELCOMEPAGE_TEXT "A little 3D buddy for the corner of your screen. It shows what Claude is doing and pops up your notifications.$\r$\n$\r$\nAfter installing, right-click your pet to pick a character and connect it to Claude Code."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Start Desk Pet now"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Install"
  ; close a running pet (and the older Red Panda Pet build) so files can be replaced
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  nsExec::Exec 'taskkill /im "RedPandaPet.exe" /f'
  Sleep 800
  Delete "$SMPROGRAMS\Red Panda Pet.lnk"
  RMDir /r "$LOCALAPPDATA\RedPandaPet"

  SetOutPath "$INSTDIR"
  File /r "..\release\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Desk Pet.exe"

  CreateShortCut "$SMPROGRAMS\Desk Pet.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\deskpet.ico"
  CreateShortCut "$DESKTOP\Desk Pet.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\deskpet.ico"

  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "Desk Pet"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\deskpet.ico"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall Desk Pet.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ; silent installs come from the self-updater: start the new version right away
  IfSilent 0 +2
    Exec '"$INSTDIR\${EXE}"'
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 800
  Delete "$SMPROGRAMS\Desk Pet.lnk"
  Delete "$DESKTOP\Desk Pet.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Desk Pet"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.deskpet.app"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
SectionEnd
