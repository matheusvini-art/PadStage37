/* PadStage37 ST7789 animation renderer. Five themes, RGB565, no malloc. */
#include <stdint.h>
#include <stddef.h>

int screen_blit(unsigned x, unsigned y, unsigned w, unsigned h,
                const uint16_t *p, size_t n);

enum { PADS, NEON, FOGOS, ONDAS, GALAXIA, THEMES };

static uint16_t band[240 * 16];
static int y0;
static uint8_t on[128], age[128];
static uint32_t t_ms;

void viz_note(unsigned n, unsigned down)
{
    n &= 127U;
    on[n] = down != 0U;
    if (down) age[n] = 0;
}

static uint16_t rgb(int r, int g, int b)
{
    return (uint16_t)(((r & 248) << 8) | ((g & 252) << 3) | (b >> 3));
}

static void rect(int x, int y, int w, int h, uint16_t c)
{
    for (int j = y; j < y + h; j++) {
        if (j < y0 || j >= y0 + 16) continue;
        for (int i = x; i < x + w; i++) {
            if (i >= 0 && i < 240) band[(j - y0) * 240 + i] = c;
        }
    }
}

static void px(int x, int y, uint16_t c, int a)
{
    if (x < 0 || x >= 240 || y < y0 || y >= y0 + 16) return;
    uint16_t *p = &band[(y - y0) * 240 + x];
    int r = (*p >> 11) & 31, g = (*p >> 5) & 63, b = *p & 31;
    r += ((((c >> 11) & 31) - r) * a) >> 8;
    g += ((((c >> 5) & 63) - g) * a) >> 8;
    b += (((c & 31) - b) * a) >> 8;
    *p = (uint16_t)((r << 11) | (g << 5) | b);
}

static int isq(int v)
{
    int r = 0;
    while ((r + 1) * (r + 1) <= v) r++;
    return r;
}

static void rrect(int x, int y, int w, int h, int rad, uint16_t c, int a, int glow)
{
    for (int j = y - glow; j < y + h + glow; j++) {
        if (j < y0 || j >= y0 + 16) continue;
        for (int i = x - glow; i < x + w + glow; i++) {
            int dx = i < x + rad ? x + rad - i :
                (i >= x + w - rad ? i - (x + w - rad - 1) : 0);
            int dy = j < y + rad ? y + rad - j :
                (j >= y + h - rad ? j - (y + h - rad - 1) : 0);
            int d = isq(dx * dx + dy * dy) - rad;
            if (d <= 0) px(i, j, c, a);
            else if (d <= glow)
                px(i, j, c, (a * (glow - d + 1) * (glow - d + 1)) /
                   (2 * (glow + 1) * (glow + 1)));
        }
    }
}

static uint16_t hue(int n, int lum)
{
    static const uint8_t c[12][3] = {
        {255,70,70},{255,120,50},{255,170,40},{255,215,50},
        {190,230,60},{90,220,100},{50,215,180},{50,190,235},
        {70,140,255},{130,110,255},{190,100,255},{255,90,190}
    };
    int k = n % 12;
    return rgb(c[k][0] * lum / 255, c[k][1] * lum / 255, c[k][2] * lum / 255);
}

static const uint8_t glyph[][7] = {
    {14,17,17,31,17,17,17},{30,17,17,30,17,17,30},
    {14,17,16,16,16,17,14},{30,17,17,17,17,17,30},
    {31,16,16,30,16,16,31},{31,16,16,30,16,16,16},
    {14,17,16,23,17,17,15},{10,10,31,10,31,10,10},
    {14,17,19,21,25,17,14},{4,12,4,4,4,4,14},
    {14,17,1,2,4,8,31},{30,1,1,14,1,1,30},
    {2,6,10,18,31,2,2},{31,16,30,1,1,17,14},
    {6,8,16,30,17,17,14},{31,1,2,4,8,8,8},
    {14,17,17,14,17,17,14},{14,17,17,15,1,2,12},
    {30,17,17,30,16,16,16},{15,16,16,14,1,1,30},
    {31,4,4,4,4,4,4}
};

static void ch(int g, int x, int y, int s, uint16_t c)
{
    for (int r = 0; r < 7; r++)
        for (int k = 0; k < 5; k++)
            if ((glyph[g][r] >> (4 - k)) & 1) rect(x + k * s, y + r * s, s, s, c);
}

static void names(void)
{
    static const uint8_t letter[12] = {2,2,3,3,4,5,5,6,6,0,0,1};
    static const uint8_t sharp[12] = {0,1,0,1,0,0,1,0,1,0,1,0};
    int list[6], n = 0;
    for (int i = 0; i < 128 && n < 6; i++) if (on[i]) list[n++] = i;
    if (!n) return;

    int s = n <= 3 ? 5 : 3, total = 0;
    for (int i = 0; i < n; i++)
        total += (2 + sharp[list[i] % 12]) * 6 * s + (i ? s * 3 : 0);
    int x = (240 - total) / 2, y = 154;
    rrect(x - 10, y - 10, total - s * 3 + 20, 7 * s + 20, 10, rgb(0,0,0), 150, 0);
    for (int i = 0; i < n; i++) {
        int p = list[i] % 12;
        ch(letter[p], x, y, s, 0xffff);
        x += 6 * s;
        if (sharp[p]) {
            ch(7, x, y, s, 0xffff);
            x += 6 * s;
        }
        ch(8 + (list[i] / 12 - 1 + 10) % 10, x, y, s, hue(list[i], 255));
        x += 9 * s;
    }
}

static const int8_t sn[32] = {
    0,25,49,71,90,106,117,125,127,125,117,106,90,71,49,25,
    0,-25,-49,-71,-90,-106,-117,-125,-127,-125,-117,-106,-90,-71,-49,-25
};

static void ring(int cx, int cy, int r, int th, uint16_t c)
{
    for (int y = y0; y < y0 + 16 && y < 196; y++)
        for (int x = 0; x < 240; x++) {
            int dx = x - cx, dy = y - cy, d = dx * dx + dy * dy;
            if (d <= r * r && d >= (r - th) * (r - th))
                band[(y - y0) * 240 + x] = c;
        }
}

static void effect(int theme)
{
    for (int n = 48; n <= 84; n++) {
        int a = age[n];
        if (!on[n] && a >= 30) continue;
        int x = 8 + (n - 48) * 224 / 36, live = on[n] ? 255 : 255 - a * 8;
        if (theme == PADS) continue;
        else if (theme == NEON) {
            int rise = on[n] ? 0 : a * 7, h = on[n] ? (a * 9 < 120 ? a * 9 + 8 : 128) : 128;
            rrect(x - 4, 190 - h - rise, 9, h, 4, hue(n,255), on[n] ? 256 : 256-a*8, 7);
            rrect(x - 1, 192 - h - rise, 3, h > 4 ? h - 4 : h, 1,
                  0xffff, on[n] ? 220 : 220-a*7, 0);
        } else if (theme == FOGOS) {
            int ag = a % 30;
            for (int k = 0; k < 16; k++) {
                int r = ag * 3 + 6;
                int px = x + sn[(k * 2 + 8) & 31] * r / 127;
                int py = 60 + (n * 13 % 60) + sn[(k * 2) & 31] * r / 127 + ag * ag / 14;
                if (py < 190) rrect(px, py, 4, 4, 2, hue(n,255), 256-ag*8, 4);
            }
        } else if (theme == ONDAS) {
            int ag = a % 24;
            ring(x, 100, ag * 6 + 10, 4, hue(n,255-ag*9));
            if (ag > 6) ring(x, 100, ag * 6 - 22, 3, hue(n,200-ag*7));
        } else if (theme == GALAXIA) {
            for (int k = 0; k < 10; k++) {
                int ph = (k * 3 + a + n) & 31, r = 20 + k * 8 + a;
                int px = 120 + sn[(ph + 8) & 31] * r / 127;
                int py = 100 + sn[ph] * r / 190;
                if (py < 190) rrect(px, py, k < 3 ? 5 : 3, k < 3 ? 5 : 3, 1, hue(n+k/4,255), live, 3);
            }
        }
    }
}

static const uint8_t PC[8][3] = {
    {255,92,92},{255,138,61},{255,210,63},{94,226,122},
    {56,214,208},{79,157,255},{167,123,255},{255,111,181}
};

static void pad(int i, int x, int y, int cell, int lit)
{
    uint16_t c = rgb(PC[i%8][0], PC[i%8][1], PC[i%8][2]);
    int grow = lit >> 7;
    rrect(x-grow, y-grow, cell+2*grow, cell+2*grow, 7, c, 256, lit>>5);
    if (lit < 250) rrect(x+2, y+2, cell-4, cell-4, 5, rgb(8,10,16), (256-lit)*180>>8, 0);
}

static void grid(void)
{
    int lit[16] = {0};
    for (int n = 48; n <= 84; n++) {
        int i = (n - 48) % 16, l = on[n] ? 256 : (age[n] < 20 ? 256 - age[n] * 13 : 0);
        if (l > lit[i]) lit[i] = l;
    }
    for (int i = 0; i < 16; i++) pad(i, 55+(i%4)*34, 20+(i/4)*32, 28, lit[i]);
}

static void text_title(int y, int s, int a)
{
    static const int8_t w[] = {18,0,3,19,20,0,6,4,-1,11,15};
    int x = (240 - (11 * 6 - 1) * s) / 2;
    for (int i = 0; i < 11; i++, x += 6 * s)
        if (w[i] >= 0)
            for (int r = 0; r < 7; r++)
                for (int k = 0; k < 5; k++)
                    if ((glyph[w[i]][r] >> (4-k)) & 1)
                        rrect(x+k*s, y+r*s, s, s, 0,
                              i < 8 ? rgb(248,243,233) : rgb(242,169,59), a, 0);
}

void viz_intro(int f)
{
    for (y0 = 0; y0 < 240; y0 += 16) {
        for (int i = 0; i < 240 * 16; i++) band[i] = rgb(8,10,16);
        for (int i = 0; i < 16; i++) {
            int row = i / 4, col = i % 4, ap = f - (row + col) * 2;
            if (ap <= 0) continue;
            int beat = f - 14 - (i * 7) % 16, wave = f - 36 - (row + col) * 2, lit = 0;
            if (beat >= 0 && beat < 6) lit = 256 - beat * 42;
            if (wave >= 0 && wave < 8 && 256 - wave * 32 > lit) lit = 256 - wave * 32;
            int cell = ap < 6 ? 20 + ap * 19 / 6 : 39;
            pad(i, 24+col*49+(39-cell)/2, 14+row*44+(39-cell)/2, cell, lit);
        }
        if (f > 22) text_title(204, 3, (f - 22) * 20 > 256 ? 256 : (f - 22) * 20);
        screen_blit(0, (unsigned)y0, 240, 16, band, 240 * 16);
    }
}

static void keys(void)
{
    static const uint8_t black[12] = {0,1,0,1,0,0,1,0,1,0,1,0};
    int w = 0;
    for (int n = 48; n <= 84; n++)
        if (!black[n%12]) { rect(10+w*10, 202, 9, 36, on[n] ? hue(n,255) : rgb(215,220,230)); w++; }
    w = 0;
    for (int n = 48; n <= 84; n++) {
        if (!black[n%12]) { w++; continue; }
        rect(10+w*10-4, 202, 7, 22, on[n] ? hue(n,255) : rgb(20,24,32));
    }
}

void viz_frame(int theme)
{
    static const uint8_t bg[THEMES][3] = {
        {8,10,16},{7,10,20},{14,7,20},{4,22,30},{3,3,12}
    };
    static const char title[THEMES] = {0};
    (void)title;
    if (theme < 0 || theme >= THEMES) theme = PADS;
    for (y0 = 0; y0 < 240; y0 += 16) {
        uint16_t c = rgb(bg[theme][0], bg[theme][1], bg[theme][2]);
        for (int i = 0; i < 240 * 16; i++) band[i] = c;
        if (theme == PADS) grid(); else effect(theme);
        names(); keys();
        for (int i = 0; i < THEMES; i++)
            rect(96+i*11, 6, 7, 7, i == theme ? rgb(242,169,59) : rgb(60,64,80));
        screen_blit(0, (unsigned)y0, 240, 16, band, 240 * 16);
    }
    for (int n = 0; n < 128; n++) if (age[n] < 255 && (age[n] < 30 || on[n])) age[n]++;
    t_ms += 60;
}

void viz_init(void)
{
    for (int i = 0; i < 128; i++) { on[i] = 0; age[i] = 255; }
}
