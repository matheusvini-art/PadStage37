#include <assert.h>
#include <stdio.h>
#include "lcd_animation.h"
static void valid(const ps37_anim_frame_t *f){unsigned i;assert(f->count<=PS37_LCD_ANIM_MAX_RECTS);for(i=0;i<f->count;i++){const ps37_anim_rect_t*r=&f->rects[i];assert(r->w&&r->h);assert((unsigned)r->x+r->w<=PS37_LCD_ANIM_WIDTH);assert((unsigned)r->y+r->h<=PS37_LCD_ANIM_HEIGHT);}}
int main(void){ps37_anim_frame_t f;unsigned s,t;for(s=0;s<5;s++){assert(ps37_lcd_anim_name((ps37_anim_style_t)s)[0]);for(t=0;t<10000;t+=33){ps37_lcd_anim_render((ps37_anim_style_t)s,60,127,t,&f);valid(&f);assert(f.count);ps37_lcd_anim_render((ps37_anim_style_t)s,-1,0,t,&f);valid(&f);assert(f.count);}}ps37_lcd_anim_render((ps37_anim_style_t)255,60,90,123,&f);valid(&f);assert(f.count);puts("LCD animation tests: PASS");return 0;}
