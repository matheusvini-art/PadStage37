/* SPDX-License-Identifier: MIT - PadStage 37 embedded LCD animations. */
#include "lcd_animation.h"
#define C_DIM 0x2104u
#define C_CYAN 0x5F7Fu
#define C_LIME 0xC7ECu
#define C_WHITE 0xFFFFu
#define C_VIOLET 0xA35Fu
static uint32_t hash32(uint32_t x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
static void add(ps37_anim_frame_t *o,int x,int y,int w,int h,uint16_t c){
 ps37_anim_rect_t *r;if(o->count>=PS37_LCD_ANIM_MAX_RECTS||w<=0||h<=0)return;
 if(x<0){w+=x;x=0;}if(y<0){h+=y;y=0;}if(x+w>(int)PS37_LCD_ANIM_WIDTH)w=(int)PS37_LCD_ANIM_WIDTH-x;
 if(y+h>(int)PS37_LCD_ANIM_HEIGHT)h=(int)PS37_LCD_ANIM_HEIGHT-y;if(w<=0||h<=0)return;
 r=&o->rects[o->count++];r->x=(uint8_t)x;r->y=(uint8_t)y;r->w=(uint8_t)w;r->h=(uint8_t)h;r->color=c;
}
const char *ps37_lcd_anim_name(ps37_anim_style_t s){
 static const char *const n[5]={"PULSE","WAVE","PARTICLES","SPECTRUM","AURORA"};return (unsigned)s<5u?n[s]:n[0];
}
void ps37_lcd_anim_render(ps37_anim_style_t s,int16_t note,uint8_t vel,uint32_t ms,ps37_anim_frame_t *o){
 unsigned i;uint32_t p=ms/33u;unsigned e=note>=0?(vel?vel:1u):0u;if(!o)return;o->count=0;if((unsigned)s>=5u)s=PS37_ANIM_PULSE;
 switch(s){
 case PS37_ANIM_PULSE:{unsigned r=note>=0?4u+p%26u:4u;add(o,120-(int)r,17,(int)r*2,2,note>=0?C_LIME:C_DIM);add(o,119,18-(int)r/2,2,(int)r,C_CYAN);add(o,12,31,(int)(e*216u/127u),3,C_LIME);break;}
 case PS37_ANIM_WAVE:for(i=0;i<30u;i++){uint32_t q=(p+i*3u+(unsigned)(note+1)*5u)&31u;int h=(int)((q<16u?q:31u-q)*(note>=0?e:12u)/127u)+1;add(o,4+(int)i*8,18-h/2,4,h,i&1u?C_CYAN:C_LIME);}break;
 case PS37_ANIM_PARTICLES:for(i=0;i<16u;i++){uint32_t q=hash32((i+1u)*0x9e3779b9u+(p/2u)*17u+(unsigned)(note+1)*97u);int x=(int)(q%232u)+4,y=(int)((q>>9)%30u)+3,z=note>=0?1+(int)((q>>19)&3u):1;add(o,x,y,z,z,(q&1u)?C_LIME:C_CYAN);}add(o,8,32,(int)(e*224u/127u),2,C_WHITE);break;
 case PS37_ANIM_SPECTRUM:for(i=0;i<20u;i++){uint32_t q=hash32(i*71u+p/2u+(unsigned)(note+1)*131u);unsigned b=note>=0?e:8u;int h=2+(int)(q%((b*25u/127u)+3u));add(o,4+(int)i*12,34-h,8,h,i%3u?C_CYAN:C_LIME);}break;
 case PS37_ANIM_AURORA:for(i=0;i<9u;i++){uint32_t q=hash32(p/2u+i*101u+(unsigned)(note+1)*43u);int x=(int)((q>>8)%190u),y=3+(int)i*4,w=24+(int)((q>>20)%48u)+(int)(e/8u);add(o,x,y,w,2,i&1u?C_VIOLET:C_CYAN);}add(o,12,32,(int)(e*216u/127u),2,C_LIME);break;
 default:break;
 }
}
