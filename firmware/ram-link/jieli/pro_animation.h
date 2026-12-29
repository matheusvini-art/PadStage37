#ifndef PADSTAGE37_PRO_ANIMATION_H
#define PADSTAGE37_PRO_ANIMATION_H

#ifdef __cplusplus
extern "C" {
#endif

enum padstage37_visual_theme {
    PADSTAGE37_THEME_PADS = 0,
    PADSTAGE37_THEME_NEON = 1,
    PADSTAGE37_THEME_FIREWORKS = 2,
    PADSTAGE37_THEME_WAVES = 3,
    PADSTAGE37_THEME_GALAXY = 4
};

/* Call from the MCU control/USB MIDI task; down=1 for Note On, 0 for Note Off. */
void viz_note(unsigned note, unsigned down);

/* Call once after LCD initialization, then play viz_intro(0..59). */
void viz_init(void);
void viz_intro(int frame);

/* Call from the GUI/control task at the desired animation frame rate. */
void viz_frame(int theme);

#ifdef __cplusplus
}
#endif
#endif
