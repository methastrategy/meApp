!macro NSIS_HOOK_POSTINSTALL
  Delete "$DESKTOP\meCraft.lnk"
  CreateShortCut "$DESKTOP\meApp.lnk" "$INSTDIR\mecraft-launcher.exe" "" "$INSTDIR\mecraft-launcher.exe" 0
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$DESKTOP\meApp.lnk"
  Delete "$DESKTOP\meCraft.lnk"
!macroend
