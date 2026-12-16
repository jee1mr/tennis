# Fedal Tennis

This is a local, unofficial tennis game. The player art is a 3D adaptation of the three photographs Jeevan supplied for this project, `rafa-1.jpeg`, `rafa-2.jpeg` and `federer.jpeg`. The court and the two texture sheets were generated with ImageGen. Player geometry, racket geometry, game logic and sound mixing are original. The prototype does not use footage or audio from the Astra rally.

## Motion

Julie Emmerson, Laurie Needham, Sean Williams and Steffi Colyer (2026), [Markerless Motion Capture Data of Tennis Players Derived with Varying System Specifications](https://doi.org/10.6084/m9.figshare.32085123.v1), figshare, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The source is a set of anonymized tennis drills. No claim is made that the pictured players performed the captured motion. We used excerpts from the first drill of participants 04, 06, 07 and 09, aligned the strokes at impact, filtered and normalized the joint data, mirrored the left-handed trial into a common coordinate system, combined the toe landmarks, removed hand markers and packed the tracks at 50 Hz. `tools/pack_motion.py` reproduces the conversion. The game retargets these clips to two players at runtime. It generates racket orientation, grip corrections, idle poses, shuffles, shot transitions and changes of direction separately.

## Sound

The following Freesound recordings were published under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The game uses selected excerpts with level adjustment, fades and filtering. `assets/court-audio.js` embeds the audio so it plays from a local file without a server.

- [Tennis hit.WAV](https://freesound.org/people/14FPanskaBubik_Lukas/sounds/418547/) by 14FPanskaBubik_Lukas
- [Tennis-Ball-Hit](https://freesound.org/people/kletton97/sounds/710041/) by kletton97
- [Tennis Serves 3](https://freesound.org/people/jamesdrake89/sounds/662266/) by jamesdrake89
- [Bola de tenis caindo](https://freesound.org/people/Negraovictor/sounds/394355/) by Negraovictor
- [Net Impact Tennis Ball Smacks Bounces](https://freesound.org/people/amsaenz03/sounds/788265/) by amsaenz03
- [Running Concrete](https://freesound.org/people/LewisEmmott5/sounds/732563/) by LewisEmmott5
- [Rubber Shoe Squeak](https://freesound.org/people/baidonovan/sounds/187343/) by baidonovan
- [Sneaker squeak rubber](https://freesound.org/people/shakaharu/sounds/88502/) by shakaharu
- [Tennis Volley and Crowd Cheer](https://freesound.org/people/muse88/sounds/490341/) by muse88
- [Estadio de atletismo](https://freesound.org/people/guanescape/sounds/640053/) by guanescape
- [Medium Crowd Clapping 5](https://freesound.org/people/jentlemen/sounds/432334/) by jentlemen
- [Rhythmic Workout Breathing](https://freesound.org/people/TSP-Talk/sounds/844843/) by TSP-Talk. These are generic, nonverbal exertion sounds.
- [esfuerzo.wav](https://freesound.org/people/mtheodp/sounds/363835/) by mtheodp. One generic exertion recording, filtered and shaped into four lengths and pitch curves. Neither player's real voice is used.

`tools/pack_sound.py` builds the local clips from the listed previews and generates the racket's swish from filtered noise. The mixer adds reflections, panning, pitch variation and a cross-faded stereo crowd loop.

## Reference material

- Court dimensions, service and scoring follow the [ITF Rules of Tennis](https://www.itftennis.com/media/7221/2026-rules-of-tennis-english.pdf). The camera stays behind the selected player at changeovers.
- The ball model uses simplified drag, Magnus lift and contact friction. See Cross and Lindsey, [Tennis Ball Trajectories](https://twu.tennis-warehouse.com/learning_center/aerodynamics2.php). Parameters are tuned for play on this court.
