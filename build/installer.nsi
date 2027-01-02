; 설치 파일. 관리자 권한 없이 내 계정 안에만 설치한다.   makensis -INPUTCHARSET UTF8 -DOUT=<폴더> -DPLUGIN=<tidyui.dll 이 든 폴더> build/installer.nsi
; 화면은 setupui/tidyui.c 가 그린다. NSIS 의 기본 창은 띄우지 않는다(SetSilent).   /S 아무 창도 없이, /UPDATE 묻지 않고 바꾼 뒤 다시 열기
; 문구를 바꾸면 setupui/make.py 로 플러그인을 다시 만들어야 새 글자가 보인다
Unicode true
!ifdef FAST
  SetCompressor zlib
!else
  SetCompressor /SOLID lzma
  SetCompressorDictSize 64
!endif
ManifestDPIAware true
!addplugindir /x86-unicode "${PLUGIN}"
ReserveFile /plugin tidyui.dll          ; 압축 맨 앞에 두어 창이 바로 뜨게 한다
!include LogicLib.nsh
!include FileFunc.nsh
!include "${OUT}/version.nsh"
!define NAME "타르코프 내비"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\TarkovNavi"
Name "${NAME}"
OutFile "${OUT}/tarkov-navi-setup.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\TarkovNavi"
Icon "icon.ico"
UninstallIcon "icon.ico"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/Korean.nlf"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1042 "ProductName" "${NAME}"
VIAddVersionKey /LANG=1042 "FileDescription" "${NAME} 설치"
VIAddVersionKey /LANG=1042 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1042 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1042 "CompanyName" "pjwwww-ai"
VIAddVersionKey /LANG=1042 "LegalCopyright" ""

Var UPDATE
Var SCREEN          ; 1 이면 화면이 떠 있다
Var WIPE            ; 1 이면 제거할 때 생존 기록과 설정까지 지운다
Var LEFT

!macro Say KIND TITLE SUB MAIN SECOND SMALL
  tidyui::show "${KIND}" "${TITLE}" "${SUB}" "${MAIN}" "${SECOND}" "${SMALL}"
  Pop $R0
!macroend
!define Say "!insertmacro Say"
!macro Step N
  ${If} $SCREEN == 1
    tidyui::progress ${N}
  ${EndIf}
!macroend
!define Step "!insertmacro Step"
!macro Shut
  ${If} $SCREEN == 1
    tidyui::close
    StrCpy $SCREEN 0
  ${EndIf}
!macroend
!define Shut "!insertmacro Shut"

; 설치나 제거가 이미 돌고 있으면 그 창을 앞으로 꺼내고 물러난다. 둘이 같은 파일을 함께 쓰면 서로 막는다
!macro Single
  StrCpy $LEFT 60
  ${Do}
    System::Call 'kernel32::CreateMutexW(p 0, i 0, w "TarkovNaviSetup") p .r8 ?e'
    Pop $9
    ${If} $9 != 183
      ${ExitDo}
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r8)'
    FindWindow $9 "TarkovNaviSetup"
    ${If} $9 != 0
    ${AndIfNot} ${Silent}
      System::Call 'user32::SetForegroundWindow(p r9)'
      SetErrorLevel 3
      Quit
    ${EndIf}
    IntOp $LEFT $LEFT - 1          ; 창이 없으면 막 끝나는 중이다. 15초까지 기다린다
    ${If} $LEFT <= 0
      SetErrorLevel 3
      Quit
    ${EndIf}
    Sleep 250
  ${Loop}
!macroend

; 켜져 있는 내비를 끄고, 파일이 풀려날 때까지 기다린다. 창을 닫아도 오른쪽 아래에 남아 있는 프로그램이라 그냥 두면 파일을 못 바꾼다
!macro CloseApp UN
Function ${UN}CloseApp
  again:
  StrCpy $LEFT 40
  loop:
  IntOp $0 $LEFT % 10
  ${If} $0 == 0
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM TarkovNavi.exe'
    Pop $0
  ${EndIf}
  IfFileExists "$INSTDIR\TarkovNavi.exe" 0 free
  ClearErrors
  FileOpen $0 "$INSTDIR\TarkovNavi.exe" a
  ${IfNot} ${Errors}
    FileClose $0
    Goto free
  ${EndIf}
  IntOp $LEFT $LEFT - 1
  Sleep 250
  IntCmp $LEFT 0 0 0 loop
  ${If} $SCREEN == 1
    ${Say} 3 "내비가 아직 켜져 있습니다" "화면 오른쪽 아래의 내비 아이콘을 눌러$\n끝낸 뒤 [다시 시도]를 눌러 주세요." "다시 시도" "그만두기" ""
    ${If} $R0 == 1
      ${Say} 1 "잠시만 기다려 주세요" "파일을 바꾸고 있습니다." "" "" ""
      Goto again
    ${EndIf}
    ${Shut}
  ${EndIf}
  SetErrorLevel 2
  Quit
  free:
  Sleep 300
FunctionEnd
!macroend
!insertmacro CloseApp ""
!insertmacro CloseApp "un."

; 옛 프로그램 파일을 치운다. 백신 따위가 붙들고 있어 지워지지 않는 것은 이름을 바꿔 옆으로 밀어 둔다. 생존 기록과 설정(data)은 건드리지 않는다
Function ClearOld
  RMDir /r "$INSTDIR\old"
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\versions\state.json"
  FindFirst $0 $1 "$INSTDIR\*.*"
  next:
  StrCmp $1 "" done
  IfFileExists "$INSTDIR\$1\*.*" skip
  Delete "$INSTDIR\$1"
  IfFileExists "$INSTDIR\$1" 0 skip
  CreateDirectory "$INSTDIR\old"
  Rename "$INSTDIR\$1" "$INSTDIR\old\$1"
  skip:
  FindNext $0 $1
  Goto next
  done:
  FindClose $0
  ClearErrors
FunctionEnd

Function .onInit
  InitPluginsDir
  ClearErrors
  ${GetParameters} $0
  ${GetOptions} $0 "/UPDATE" $1
  ${IfNot} ${Errors}
    StrCpy $UPDATE 1
  ${EndIf}
  !insertmacro Single
  ${If} ${Silent}
    Return
  ${EndIf}
  StrCpy $SCREEN 1
  ${If} $UPDATE == 1
    ${Say} 1 "새 버전으로 바꾸는 중" "다 바뀌면 내비가 저절로 다시 열립니다." "" "" "버전 ${VERSION}"
  ${Else}
    ${If} ${FileExists} "$INSTDIR\TarkovNavi.exe"
      ${Say} 0 "${NAME}" "지금 깔린 내비를 이 버전으로 바꿉니다.$\n생존 기록과 설정은 그대로 남습니다." "새 버전으로 바꾸기" "" "버전 ${VERSION}"
    ${ElseIf} ${FileExists} "$INSTDIR\data\settings.json"
      ${Say} 0 "${NAME}" "전에 남겨 둔 생존 기록과 설정을$\n이어서 씁니다." "설치" "" "버전 ${VERSION} · 관리자 권한이 필요 없습니다"
    ${Else}
      ${Say} 0 "${NAME}" "타르코프 맵을 3D로 보며$\n내 위치와 탈출구까지 길을 안내합니다." "설치" "" "버전 ${VERSION} · 관리자 권한이 필요 없습니다"
    ${EndIf}
    ${If} $R0 != 1
      ${Shut}
      Quit
    ${EndIf}
    ${Say} 1 "설치하는 중" "잠시만 기다려 주세요." "" "" "버전 ${VERSION}"
  ${EndIf}
  SetSilent silent
FunctionEnd

Function .onInstSuccess
  ${Step} 100
  ${If} $SCREEN == 1
    Sleep 700
  ${EndIf}
  SetOutPath "$INSTDIR"
  ${If} $UPDATE == 1
    Exec '"$INSTDIR\TarkovNavi.exe"'
    ${If} $SCREEN == 1
      Sleep 900
    ${EndIf}
  ${ElseIf} $SCREEN == 1
    ${Say} 2 "설치를 마쳤습니다" "타르코프를 켜기 전이나 켠 뒤,$\n아무 때나 열어 두면 됩니다." "내비 열기" "나중에 열기" ""
    ${If} $R0 == 1
      Exec '"$INSTDIR\TarkovNavi.exe"'
    ${EndIf}
  ${EndIf}
  ${Shut}
FunctionEnd

Function .onInstFailed
  ${If} $SCREEN == 1
    ${Say} 3 "설치하지 못했습니다" "백신 프로그램이 막고 있지 않은지 확인하고$\n설치 파일을 다시 실행해 주세요." "닫기" "" ""
    ${Shut}
  ${EndIf}
FunctionEnd

Section
  Call CloseApp
  ${Step} 6
  Call ClearOld
  ${Step} 12
  SetOutPath "$INSTDIR\versions"
  File "${OUT}/win/versions/*.*"
  ${Step} 20
  SetOutPath "$INSTDIR"
  File "${OUT}/win/TarkovNavi.exe"
  ${Step} 66
  File "${OUT}/win/*.dll"
  ${Step} 82
  File /x TarkovNavi.exe /x *.dll "${OUT}/win/*.*"
  ${Step} 90
  SetOutPath "$INSTDIR\resources"
  File /r "${OUT}/win/resources/*.*"
  SetOutPath "$INSTDIR\locales"
  File /r "${OUT}/win/locales/*.*"
  ${Step} 96
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortCut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\TarkovNavi.exe"
  ${If} $UPDATE != 1          ; 바탕 화면에서 치운 바로 가기를 업데이트할 때마다 다시 만들지 않는다
    CreateShortCut "$DESKTOP\${NAME}.lnk" "$INSTDIR\TarkovNavi.exe"
  ${EndIf}
  WriteRegStr HKCU "${KEY}" "DisplayName" "${NAME}"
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
  RMDir /r "$INSTDIR\old"
  ClearErrors
SectionEnd

Function un.onInit
  InitPluginsDir
  !insertmacro Single
  ${If} ${Silent}
    Return
  ${EndIf}
  StrCpy $SCREEN 1
  ${Say} 0 "${NAME} 제거" "이 컴퓨터에서 프로그램을 지웁니다." "제거" "그만두기" ""
  ${If} $R0 != 1
    ${Shut}
    Quit
  ${EndIf}
  ${Say} 3 "생존 기록은 남겨 둘까요?" "생존 기록과 설정을 남겨 두면$\n다시 설치했을 때 이어서 쓸 수 있습니다." "남겨 두기" "기록까지 지우기" ""
  ${If} $R0 == 0
    ${Shut}
    Quit
  ${ElseIf} $R0 == 2
    StrCpy $WIPE 1
  ${EndIf}
  ${Say} 1 "제거하는 중" "잠시만 기다려 주세요." "" "" ""
  SetSilent silent
FunctionEnd

Function un.onUninstSuccess
  ${Step} 100
  ${If} $SCREEN == 1
    Sleep 700
    ${If} $WIPE == 1
      ${Say} 2 "제거를 마쳤습니다" "" "닫기" "" ""
    ${Else}
      ${Say} 2 "제거를 마쳤습니다" "생존 기록과 설정은 남겨 두었습니다." "닫기" "" ""
    ${EndIf}
  ${EndIf}
  ${Shut}
FunctionEnd

Section Uninstall
  Call un.CloseApp
  ${Step} 20
  SetOutPath "$TEMP"
  Delete "$DESKTOP\${NAME}.lnk"
  Delete "$SMPROGRAMS\${NAME}.lnk"
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  ${Step} 45
  RMDir /r "$INSTDIR\versions"
  RMDir /r "$INSTDIR\old"
  Delete "$INSTDIR\*.*"
  ${Step} 80
  ${If} $WIPE == 1
    RMDir /r "$INSTDIR\data"
  ${EndIf}
  RMDir "$INSTDIR"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "kr.tarkovnavi.app"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
