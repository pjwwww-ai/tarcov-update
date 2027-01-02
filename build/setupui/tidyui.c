/* 설치 화면. "엑셀 정리"의 설치 화면과 같은 모양에 우리 색을 입혔다. NSIS 가 부르는 플러그인이다. 앱과 같은 모양의 창을 스레드 하나에서 부드럽게 그린다.
   tidyui::show 종류 제목 설명 큰단추 작은단추 아랫글   -> 누른 것을 쌓는다: 1 큰 단추, 2 작은 단추, 0 닫기
       종류: 0 앱 그림, 1 진행 막대, 2 끝남, 3 알림. 큰단추가 비어 있으면 기다리지 않는다
   tidyui::progress 0~100
   tidyui::close */
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <windowsx.h>
#include <math.h>
#include <gdiplus.h>

typedef struct { void *flags; int (__stdcall *run)(int, HWND); void (__stdcall *check)(WCHAR *); int (__stdcall *stay)(HMODULE, UINT_PTR (__cdecl *)(int)); } nsis;
typedef struct stack { struct stack *next; WCHAR text[1]; } stack;
static int g_size;
static stack **g_top;

static void pop(WCHAR *out, int room) {
    out[0] = 0;
    if (!g_top || !*g_top) return;
    stack *s = *g_top;
    lstrcpynW(out, s->text, room);
    *g_top = s->next;
    GlobalFree(s);
}
static void push(const WCHAR *t) {
    stack *s = GlobalAlloc(GPTR, sizeof(stack) + g_size * sizeof(WCHAR));
    lstrcpynW(s->text, t, g_size);
    s->next = *g_top;
    *g_top = s;
}

extern const unsigned char font_regular[], font_bold[];
extern const int font_regular_size, font_bold_size;

#define W 440                   /* 카드 크기 */
#define H 432
#define M 34                    /* 그림자 자리 */
typedef struct { int kind; WCHAR title[128], sub[1024], main[64], second[64], small[256]; } page;

static page now, old;
static CRITICAL_SECTION guard;
static HANDLE thread, ready, pressed;
static HWND win;
static HMODULE self;
static int answer, serial, seen, over = -1, held = -1, closing;
static float k = 1, aim, bar, turn = 1, warm[3], life, spin, tick;
static HDC sheet;
static HBITMAP dib;
static void *bits;
static GpBitmap *canvas, *card;
static GpFontCollection *fonts[2];
static GpFontFamily *family[2];

static ARGB mix(ARGB a, ARGB b, float t) {
    ARGB out = 0;
    for (int s = 0; s < 32; s += 8) { float x = (a >> s) & 255, y = (b >> s) & 255; out |= (ARGB)(x + (y - x) * t + .5f) << s; }
    return out;
}
static ARGB fade(ARGB c, float t) { return (c & 0xffffff) | ((ARGB)((c >> 24) * t) << 24); }
static float ease(float t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return 1 - (1 - t) * (1 - t) * (1 - t); }

static void round_box(GpGraphics *g, float x, float y, float w, float h, float r, ARGB color) {
    if (w <= 0 || h <= 0) return;
    GpPath *p; GpSolidFill *b;
    if (r * 2 > h) r = h / 2;
    if (r * 2 > w) r = w / 2;
    GdipCreatePath(FillModeAlternate, &p);
    GdipAddPathArc(p, x, y, 2 * r, 2 * r, 180, 90); GdipAddPathArc(p, x + w - 2 * r, y, 2 * r, 2 * r, 270, 90);
    GdipAddPathArc(p, x + w - 2 * r, y + h - 2 * r, 2 * r, 2 * r, 0, 90); GdipAddPathArc(p, x, y + h - 2 * r, 2 * r, 2 * r, 90, 90);
    GdipClosePathFigure(p);
    GdipCreateSolidFill(color, &b);
    GdipFillPath(g, (GpBrush *)b, p);
    GdipDeleteBrush((GpBrush *)b); GdipDeletePath(p);
}
static void circle(GpGraphics *g, float x, float y, float r, ARGB color) {
    GpSolidFill *b; GdipCreateSolidFill(color, &b); GdipFillEllipse(g, (GpBrush *)b, x - r, y - r, 2 * r, 2 * r); GdipDeleteBrush((GpBrush *)b);
}
static void line(GpGraphics *g, const float *q, int n, float wide, ARGB color) {
    GpPen *p; GdipCreatePen1(color, wide, UnitPixel, &p);
    GdipSetPenLineCap197819(p, LineCapRound, LineCapRound, DashCapRound); GdipSetPenLineJoin(p, LineJoinRound);
    GdipDrawLines(g, p, (const GpPointF *)q, n); GdipDeletePen(p);
}
static void words(GpGraphics *g, const WCHAR *t, int bold, float size, float x, float y, float w, float h, ARGB color, int middle) {
    if (!*t || !family[bold]) return;
    GpFont *f; GpStringFormat *s; GpSolidFill *b; GpRectF box = {x, y, w, h};
    GdipCreateFont(family[bold], size, FontStyleRegular, UnitPixel, &f);
    GdipCreateStringFormat(0, 0, &s);
    GdipSetStringFormatAlign(s, StringAlignmentCenter);
    GdipSetStringFormatLineAlign(s, middle ? StringAlignmentCenter : StringAlignmentNear);
    GdipCreateSolidFill(color, &b);
    GdipDrawString(g, t, -1, f, &box, s, (GpBrush *)b);
    GdipDeleteBrush((GpBrush *)b); GdipDeleteStringFormat(s); GdipDeleteFont(f);
}

/* 앱 그림. build/icon.py 의 256 칸짜리 그림과 같다 */
static void shape(GpGraphics *g, const float *q, int n, float x, float y, float u, ARGB fill, float wide, ARGB edge) {
    GpPointF p[8]; GpSolidFill *b; GpPen *e;
    for (int i = 0; i < n; i++) { p[i].X = x + q[i * 2] * u; p[i].Y = y + q[i * 2 + 1] * u; }
    GdipCreateSolidFill(fill, &b); GdipFillPolygon(g, (GpBrush *)b, p, n, FillModeAlternate); GdipDeleteBrush((GpBrush *)b);
    GdipCreatePen1(edge, wide * u, UnitPixel, &e); GdipSetPenLineJoin(e, LineJoinRound); GdipDrawPolygon(g, e, p, n); GdipDeletePen(e);
}
static void logo(GpGraphics *g, float cx, float cy, float size, float a) {
    float u = size / 256, x = cx - size / 2, y = cy - size / 2;
    const float map[] = {40, 184, 128, 142, 216, 184, 128, 226}, me[] = {128, 36, 188, 172, 128, 140, 68, 172};
    round_box(g, x + 8 * u, y + 8 * u, 240 * u, 240 * u, 54 * u, fade(0xff2b363e, a));
    shape(g, map, 4, x, y, u, fade(0xff1d252b, a), 9, fade(0xff52626d, a));
    float l[] = {x + 84 * u, y + 163 * u, x + 172 * u, y + 205 * u}, m[] = {x + 172 * u, y + 163 * u, x + 84 * u, y + 205 * u};
    line(g, l, 2, 9 * u, fade(0xff52626d, a)); line(g, m, 2, 9 * u, fade(0xff52626d, a));
    shape(g, me, 4, x, y, u, fade(0xff2f9bff, a), 11, fade(0xffffffff, a));
}

static void place(int i, float *b) {         /* 0 큰 단추, 1 작은 단추, 2 닫기 */
    if (i == 0) { b[0] = 44; b[1] = 290; b[2] = W - 88; b[3] = 56; }
    else if (i == 1) { b[0] = 130; b[1] = 356; b[2] = W - 260; b[3] = 38; }
    else { b[0] = W - 54; b[1] = 14; b[2] = 40; b[3] = 40; }
}
static int there(int i) { return i == 0 ? now.main[0] != 0 : i == 1 ? now.second[0] != 0 : now.main[0] != 0; }

static void body(GpGraphics *g, const page *p, float a, float dy, int live) {
    float cx = M + W / 2.f, top = M + dy;
    if (a <= 0) return;
    if (p->kind == 2) {
        float t = live ? ease(life / .45f) : 1;
        circle(g, cx, top + 100, 41 * (.6f + .4f * t), fade(0xff2aa95b, a));
        float d = live ? ease((life - .15f) / .4f) : 1, ax = cx - 17, ay = top + 101, bx = cx - 5, by = top + 113, ex = cx + 18, ey = top + 88;
        if (d > 0) {
            float f = d < .35f ? d / .35f : 1, h = d < .35f ? 0 : (d - .35f) / .65f;
            float q[] = {ax, ay, ax + (bx - ax) * f, ay + (by - ay) * f, bx + (ex - bx) * h, by + (ey - by) * h};
            line(g, q, h > 0 ? 3 : 2, 7, fade(0xffffffff, a));
        }
    } else if (p->kind == 3) {
        circle(g, cx, top + 100, 41, fade(0xff3a301d, a));
        float q[] = {cx, top + 82, cx, top + 105}; line(g, q, 2, 7, fade(0xffffb02e, a)); circle(g, cx, top + 118, 4, fade(0xffffb02e, a));
    } else logo(g, cx, top + 100, 92, a);
    words(g, p->title, 1, 26, M + 24, top + 166, W - 48, 40, fade(0xffe9eef1, a), 1);
    words(g, p->sub, 0, 15.5f, M + 36, top + 212, W - 72, 70, fade(0xffa3b1ba, a), 0);
    if (p->kind == 1) {
        float x = M + 60, y = top + 312, w = W - 120;
        round_box(g, x, y, w, 8, 4, fade(0xff2a343b, a));
        round_box(g, x, y, w * bar < 8 ? 8 : w * bar, 8, 4, fade(0xff2f9bff, a));
        GpRectF clip = {x, y, w * bar, 8};                       /* 멈춘 것처럼 보이지 않게 빛이 지나간다 */
        if (w * bar > 20) {
            float s = x + fmodf(spin * 190, w + 160) - 80;
            GdipSetClipRect(g, clip.X + 2, clip.Y, clip.Width - 4, clip.Height, CombineModeReplace);
            for (int i = 0; i < 12; i++) round_box(g, s + i * 3, y, 60 - i * 6, 8, 4, fade(0x10ffffff, a));
            GdipResetClip(g);
        }
        WCHAR t[16]; wsprintfW(t, L"%d%%", (int)(bar * 100 + .5f));
        words(g, t, 1, 14, x, y + 14, w, 26, fade(0xffa3b1ba, a), 1);
    }
    if (p->main[0]) {
        float b[4]; place(0, b);
        float h = live ? warm[0] : 0, lift = held == 0 && live ? 0 : -1.5f * h;
        for (int i = 0; i < 9 && h > 0; i++) round_box(g, M + b[0] + 6 - i, top + b[1] + 10 - i * .6f + lift, b[2] - 12 + 2 * i, b[3] - 4 + i * 1.6f, 18 + i, fade(0x082f9bff, a * h));
        round_box(g, M + b[0], top + b[1] + lift, b[2], b[3], 18, fade(mix(0xff2188ee, 0xff3ba2ff, h), a));
        words(g, p->main, 1, 17.5f, M + b[0], top + b[1] + lift, b[2], b[3], fade(0xffffffff, a), 1);
    }
    if (p->second[0]) {
        float b[4]; place(1, b);
        round_box(g, M + b[0], top + b[1], b[2], b[3], 12, fade(mix(0x002a343b, 0xff2a343b, live ? warm[1] : 0), a));
        words(g, p->second, 0, 15, M + b[0], top + b[1], b[2], b[3], fade(mix(0xffa3b1ba, 0xffe9eef1, live ? warm[1] : 0), a), 1);
    }
    words(g, p->small, 0, 13, M + 24, top + H - 72, W - 48, 34, fade(0xff7d8b94, a), 1);
}

static void draw(void) {
    GpGraphics *g;
    float show = ease(closing ? 1 - tick / .16f : tick / .28f), t = ease(turn);
    int w = (int)((W + 2 * M) * k), h = (int)((H + 2 * M) * k);
    GdipGetImageGraphicsContext((GpImage *)canvas, &g);
    GdipSetCompositingMode(g, CompositingModeSourceCopy);
    GdipDrawImageRectI(g, (GpImage *)card, 0, 0, w, h);
    GdipSetCompositingMode(g, CompositingModeSourceOver);
    GdipSetSmoothingMode(g, SmoothingModeAntiAlias);
    GdipSetPixelOffsetMode(g, PixelOffsetModeHalf);
    GdipSetTextRenderingHint(g, TextRenderingHintAntiAlias);
    GdipScaleWorldTransform(g, k, k, MatrixOrderPrepend);
    EnterCriticalSection(&guard);
    if (turn < 1) body(g, &old, 1 - ease(turn * 2), 0, 0);
    body(g, &now, t, (1 - t) * 14, 1);
    if (now.main[0]) {                                           /* 닫기 */
        circle(g, M + W - 34, M + 34, 18, fade(0xff2a343b, warm[2]));
        float x = M + W - 34, y = M + 34, a[] = {x - 5.5f, y - 5.5f, x + 5.5f, y + 5.5f}, b[] = {x + 5.5f, y - 5.5f, x - 5.5f, y + 5.5f};
        ARGB c = mix(0xff7d8b94, 0xffe9eef1, warm[2]); line(g, a, 2, 1.8f, c); line(g, b, 2, 1.8f, c);
    }
    LeaveCriticalSection(&guard);
    GdipDeleteGraphics(g);
    GdiFlush();
    BLENDFUNCTION f = {AC_SRC_OVER, 0, (BYTE)(255 * show), AC_SRC_ALPHA};
    SIZE size = {w, h}; POINT zero = {0, 0};
    UpdateLayeredWindow(win, NULL, NULL, &size, sheet, &zero, 0, &f, ULW_ALPHA);
}

static int hit(LPARAM l) {
    float x = GET_X_LPARAM(l) / k - M, y = GET_Y_LPARAM(l) / k - M, b[4];
    for (int i = 0; i < 3; i++) { place(i, b); if (there(i) && x >= b[0] && x < b[0] + b[2] && y >= b[1] && y < b[1] + b[3]) return i; }
    return -1;
}
static void reply(int i) { if (there(i)) { answer = i == 0 ? 1 : i == 1 ? 2 : 0; SetEvent(pressed); } }

static LRESULT CALLBACK proc(HWND h, UINT m, WPARAM w, LPARAM l) {
    switch (m) {
    case WM_MOUSEMOVE: {
        TRACKMOUSEEVENT t = {sizeof t, TME_LEAVE, h, 0}; TrackMouseEvent(&t); over = hit(l); return 0; }
    case WM_MOUSELEAVE: over = -1; return 0;
    case WM_LBUTTONDOWN:
        held = hit(l);
        if (held < 0) { ReleaseCapture(); SendMessageW(h, WM_NCLBUTTONDOWN, HTCAPTION, 0); } else SetCapture(h);
        return 0;
    case WM_LBUTTONUP: { int i = held; held = -1; ReleaseCapture(); if (i >= 0 && hit(l) == i) reply(i); return 0; }
    case WM_KEYDOWN:
        if (w == VK_RETURN || w == VK_SPACE) reply(0); else if (w == VK_ESCAPE) reply(2);
        return 0;
    case WM_CLOSE: reply(2); return 0;
    case WM_SETCURSOR: SetCursor(LoadCursorW(NULL, (LPCWSTR)(over >= 0 ? IDC_HAND : IDC_ARROW))); return TRUE;
    }
    return DefWindowProcW(h, m, w, l);
}

static DWORD WINAPI life_of_window(void *unused) {
    ULONG_PTR token; GdiplusStartupInput in = {1, NULL, FALSE, FALSE};
    GdiplusStartup(&token, &in, NULL);
    const unsigned char *data[] = {font_regular, font_bold}; int sizes[] = {font_regular_size, font_bold_size};
    for (int i = 0; i < 2; i++) {
        int n = 0;
        GdipNewPrivateFontCollection(&fonts[i]);
        GdipPrivateAddMemoryFont(fonts[i], data[i], sizes[i]);
        GdipGetFontCollectionFamilyList(fonts[i], 1, &family[i], &n);
        if (!n && GdipCreateFontFamilyFromName(L"Malgun Gothic", NULL, &family[i])) GdipGetGenericFontFamilySansSerif(&family[i]);
    }
    HDC screen = GetDC(NULL);
    k = GetDeviceCaps(screen, LOGPIXELSX) / 96.f;
    int w = (int)((W + 2 * M) * k), h = (int)((H + 2 * M) * k);
    BITMAPINFO info = {{sizeof(BITMAPINFOHEADER), w, -h, 1, 32, BI_RGB}};
    sheet = CreateCompatibleDC(screen);
    dib = CreateDIBSection(screen, &info, DIB_RGB_COLORS, &bits, NULL, 0);
    HGDIOBJ before = SelectObject(sheet, dib);
    ReleaseDC(NULL, screen);
    GdipCreateBitmapFromScan0(w, h, w * 4, PixelFormat32bppPARGB, bits, &canvas);
    GdipCreateBitmapFromScan0(w, h, 0, PixelFormat32bppPARGB, NULL, &card);
    GpGraphics *g;                                               /* 카드와 그림자는 한 번만 그린다 */
    GdipGetImageGraphicsContext((GpImage *)card, &g);
    GdipGraphicsClear(g, 0);
    GdipSetSmoothingMode(g, SmoothingModeAntiAlias);
    GdipScaleWorldTransform(g, k, k, MatrixOrderPrepend);
    for (int i = 26; i > 0; i--) round_box(g, M - i, M - i + 8, W + 2 * i, H + 2 * i, 28 + i, 0x021e2026 + (i < 9 ? 0x01000000 : 0));
    round_box(g, M - 1, M - 1, W + 2, H + 2, 29, 0xff323d45);                /* 어두운 바탕 화면에서도 카드의 끝이 보이게 */
    round_box(g, M, M, W, H, 28, 0xff1b2126);
    GdipDeleteGraphics(g);

    HINSTANCE exe = GetModuleHandleW(NULL);
    WNDCLASSEXW c = {sizeof c, 0, proc, 0, 0, self, LoadIconW(exe, MAKEINTRESOURCEW(103)), NULL, NULL, NULL, L"TarkovNaviSetup", NULL};
    RegisterClassExW(&c);
    RECT area; SystemParametersInfoW(SPI_GETWORKAREA, 0, &area, 0);
    win = CreateWindowExW(WS_EX_LAYERED | WS_EX_APPWINDOW, L"TarkovNaviSetup", L"타르코프 내비", WS_POPUP | WS_SYSMENU | WS_MINIMIZEBOX,
                          (area.left + area.right - w) / 2, (area.top + area.bottom - h) / 2, w, h, NULL, NULL, self, NULL);
    draw();
    ShowWindow(win, SW_SHOW); SetForegroundWindow(win); SetFocus(win);
    SetEvent(ready);

    HRESULT (WINAPI *flush)(void) = (void *)GetProcAddress(LoadLibraryW(L"dwmapi.dll"), "DwmFlush");
    LARGE_INTEGER rate, a, b; QueryPerformanceFrequency(&rate); QueryPerformanceCounter(&a);
    for (;;) {
        MSG m; int busy = 0;
        while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) { TranslateMessage(&m); DispatchMessageW(&m); busy = 1; }
        QueryPerformanceCounter(&b);
        float dt = (float)(b.QuadPart - a.QuadPart) / rate.QuadPart; a = b;
        if (dt > .05f) dt = .05f;
        if (closing == 1) { closing = 2; tick = 0; }
        if (seen != serial) { seen = serial; turn = 0; life = 0; busy = 1; }
        tick += dt; life += dt; spin += dt;
        if (turn < 1) { turn += dt / .34f; if (turn > 1) turn = 1; busy = 1; }
        for (int i = 0; i < 3; i++) {
            float to = there(i) && over == i, was = warm[i];
            warm[i] += (to - warm[i]) * (1 - expf(-dt * 18));
            if (fabsf(warm[i] - to) < .01f) warm[i] = to;
            if (warm[i] != was) busy = 1;
        }
        if (now.kind == 1) { bar += (aim - bar) * (1 - expf(-dt * 5)); busy = 1; }
        if (tick < .35f || now.kind == 2 && life < .7f) busy = 1;
        if (closing && tick > .16f) break;
        if (busy || closing) { draw(); if (!flush || flush() != S_OK) Sleep(12); else Sleep(1); }
        else MsgWaitForMultipleObjects(0, NULL, FALSE, 30, QS_ALLINPUT);
    }
    DestroyWindow(win); UnregisterClassW(L"TarkovNaviSetup", self); win = NULL;
    GdipDisposeImage((GpImage *)canvas); GdipDisposeImage((GpImage *)card);
    SelectObject(sheet, before); DeleteObject(dib); DeleteDC(sheet);
    for (int i = 0; i < 2; i++) { GdipDeleteFontFamily(family[i]); GdipDeletePrivateFontCollection(&fonts[i]); }
    GdiplusShutdown(token);
    return 0;
}

static UINT_PTR __cdecl alive(int why) { return 0; }
#define OPEN g_size = size; g_top = top
__declspec(dllexport) void __cdecl show(HWND parent, int size, WCHAR *vars, stack **top, void *extra) {
    static page p; WCHAR n[16];
    OPEN;
    pop(n, 16); p.kind = n[0] - '0';
    pop(p.title, 128); pop(p.sub, 1024); pop(p.main, 64); pop(p.second, 64); pop(p.small, 256);
    if (!thread) {
        ((nsis *)extra)->stay(self, alive);                      /* 부를 때마다 내려가지 않게 */
        InitializeCriticalSection(&guard);
        ready = CreateEventW(NULL, FALSE, FALSE, NULL); pressed = CreateEventW(NULL, FALSE, FALSE, NULL);
        now = p; closing = 0;
        thread = CreateThread(NULL, 0, life_of_window, NULL, 0, NULL);
        WaitForSingleObject(ready, 15000);
    } else {
        EnterCriticalSection(&guard); old = now; now = p; over = held = -1; serial++; LeaveCriticalSection(&guard);
    }
    ResetEvent(pressed);
    if (p.main[0]) { WaitForSingleObject(pressed, INFINITE); wsprintfW(n, L"%d", answer); } else lstrcpyW(n, L"");
    push(n);
}
__declspec(dllexport) void __cdecl progress(HWND parent, int size, WCHAR *vars, stack **top, void *extra) {
    WCHAR n[16]; int v = 0;
    OPEN; pop(n, 16);
    for (WCHAR *c = n; *c >= '0' && *c <= '9'; c++) v = v * 10 + *c - '0';
    aim = (v > 100 ? 100 : v) / 100.f;
}
__declspec(dllexport) void __cdecl close(HWND parent, int size, WCHAR *vars, stack **top, void *extra) {
    if (!thread) return;
    closing = 1;
    WaitForSingleObject(thread, 3000); CloseHandle(thread); thread = NULL;
}
BOOL WINAPI DllMain(HINSTANCE h, DWORD why, void *unused) { if (why == DLL_PROCESS_ATTACH) self = h; return TRUE; }
