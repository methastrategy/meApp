!define LEGACY_UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\meCraft"
Var LegacyLauncherDir

!macro NSIS_HOOK_PREINSTALL
  ReadRegStr $LegacyLauncherDir HKCU "${LEGACY_UNINSTALL_KEY}" "UninstallString"
  ${If} $LegacyLauncherDir != ""
    ; Tauri stores the quoted path to uninstall.exe.
    StrCpy $LegacyLauncherDir $LegacyLauncherDir -1 1
    ${GetParent} $LegacyLauncherDir $LegacyLauncherDir
    ${If} $LegacyLauncherDir == $INSTDIR
      ; Never run the old uninstaller against the new installation.
      MessageBox MB_ICONSTOP "Select a different installation folder for meApps." /SD IDOK
      SetErrorLevel 1
      Abort
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $LegacyLauncherDir != ""
  ${AndIf} ${FileExists} "$LegacyLauncherDir\uninstall.exe"
    ; /UPDATE preserves the shared profile.
    ExecWait '"$LegacyLauncherDir\uninstall.exe" /S /UPDATE' $0
    ${If} $0 != 0
      MessageBox MB_ICONEXCLAMATION "Close meCraft and run the meApps installer again to complete the upgrade." /SD IDOK
      SetErrorLevel 1
    ${Else}
      Delete "$SMPROGRAMS\meCraft\meCraft.lnk"
      RMDir "$SMPROGRAMS\meCraft"
      Delete "$SMPROGRAMS\meCraft.lnk"
    ${EndIf}
  ${EndIf}
  Delete "$DESKTOP\meCraft.lnk"
  CreateShortCut "$DESKTOP\meApps.lnk" "$INSTDIR\mecraft-launcher.exe" "" "$INSTDIR\mecraft-launcher.exe" 0
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$DESKTOP\meApps.lnk"
!macroend
