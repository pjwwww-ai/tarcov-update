; 설치 파일. 관리자 권한 없이 내 계정 안에만 설치한다.   makensis -DOUT=<폴더> build/installer.nsi
Unicode true
!include "MUI2.nsh"
!include "${OUT}/version.nsh"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\TarkovNavi"
Name "타르코프 내비"
OutFile "${OUT}/tarkov-navi-setup.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\TarkovNavi"
!ifdef FAST
  SetCompressor zlib
!else
  SetCompressor /SOLID lzma
  SetCompressorDictSize 64
!endif
ManifestDPIAware true
BrandingText "타르코프 내비 ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "타르코프 내비"
VIAddVersionKey "FileDescription" "타르코프 내비 설치"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "pjwwww-ai"
VIAddVersionKey "LegalCopyright" ""
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_TITLE "설치가 끝났습니다"
!define MUI_FINISHPAGE_TEXT "타르코프를 켜기 전이나 켠 뒤, 아무 때나 열어 두면 됩니다. 레이드가 시작되면 게임 위에 작은 지도가 나타납니다."
!define MUI_FINISHPAGE_RUN "$INSTDIR\TarkovNavi.exe"
!define MUI_FINISHPAGE_RUN_TEXT "타르코프 내비 열기"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"

!macro CLOSEAPP
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /T /IM TarkovNavi.exe'
  Pop $0
  Sleep 700
!macroend

Section "설치"
  !insertmacro CLOSEAPP
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\versions\state.json"
  File /r "${OUT}/win/*.*"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortCut "$SMPROGRAMS\타르코프 내비.lnk" "$INSTDIR\TarkovNavi.exe"
  CreateShortCut "$DESKTOP\타르코프 내비.lnk" "$INSTDIR\TarkovNavi.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "타르코프 내비"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "pjwwww-ai"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\TarkovNavi.exe"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  SectionGetSize 0 $0
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  !insertmacro CLOSEAPP
  Delete "$DESKTOP\타르코프 내비.lnk"
  Delete "$SMPROGRAMS\타르코프 내비.lnk"
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\versions"
  Delete "$INSTDIR\*.*"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "생존 기록과 설정도 함께 지울까요?$\n아니요를 누르면 남겨 두어, 다시 설치했을 때 이어서 쓸 수 있습니다." /SD IDNO IDNO keep
  RMDir /r "$INSTDIR\data"
  keep:
  RMDir "$INSTDIR"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "kr.tarkovnavi.app"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
