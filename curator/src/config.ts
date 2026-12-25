import type { Tier } from '@couchmayne/schedule'

// CouchMayne channel lineup.
//
// Curation is editorial: `include` pins exact archive.org identifiers in
// playback order; `search` autofills the rest up to `maxItems`; `exclude`
// (channel) and the global `exclude` ban identifiers; `breaks` inserts
// interstitial cards every N programs.
//
// A `clean` channel never carries a grey item: whatever the search turns up
// must declare a public-domain or CC BY/BY-SA licence, or come from a
// collection marked `trustSource`.
//
// Loop depth = number of items × their durations. Block channels repeat
// quickly on purpose; most others take between 6 and 24 hours to cycle.
// To deepen a channel, raise `maxItems`, and `searchRows` with it: a search
// can't fill more places than it returns.

export interface ChannelDef {
  id: string
  name: string
  /** Cable-style channel number. */
  number: number
  tier: Tier
  description: string
  /** Exact archive.org identifiers, in playback order. */
  include?: string[]
  /** Identifiers to always skip for this channel. */
  exclude?: string[]
  /** Search used to fill the channel up to `maxItems` (after `include`). */
  search?: {
    query: string
    sort?: string
  }
  /**
   * Take the channel's tier for searched items that declare no licence. This
   * is an assumption about the collection being searched, not proof about any
   * one film, so it is set only where the collection itself is known for
   * public-domain material. Without it such items count as grey, and a clean
   * channel turns them down. Items in `include` are taken as vouched for too,
   * unless they declare a licence themselves: then that counts.
   */
  trustSource?: boolean
  /** Hard cap on *video* items per channel (breaks are added on top). */
  maxItems?: number
  /** Insert an interstitial "break" card every N programs. */
  breaks?: {
    every?: number
    label?: string
    durationSec?: number
  }
}

export interface CuratorConfig {
  searchRows: number
  defaultMaxItems: number
  minDurationSec: number
  maxDurationSec: number
  /** Milliseconds to wait between metadata requests (be nice to archive.org). */
  requestDelayMs: number
  /** Concurrent metadata fetches per channel. */
  concurrency: number
  /** Global ban-list of identifiers, applied to every channel. */
  exclude?: string[]
  /** Identifiers that count as grey whatever licence their uploader declares. */
  grey?: string[]
  channels: ChannelDef[]
}

// Films uploaded to archive.org's feature_films as if free to share, but which
// are recent commercial releases or studio pictures whose copyright was
// normally renewed, or foreign films of a kind whose US copyright came back in
// 1996. Judged by title, studio and year, not looked up. Kept off the clean film channels.
const notPublicDomain = [
  // Horror
  'its-alive-2009-dvdrip-xvid', // 2009 release, DVD rip
  'hush-2008-dvdrip', // 2008 release, DVD rip
  'count-yorga-vampire-1970', // American International, 1970
  'diabolique.-1955', // French studio film, still sold
  'dracula-prince-of-darkness-1966_20240606', // Hammer, 1966
  'the-gorgon_202406', // Hammer, 1964
  'hands-of-the-ripper-1971', // Hammer, 1971
  'the-hound-of-the-baskevilles-1959', // Hammer, 1959
  'devils-of-darkness-cauldron-of-blood', // Fox, 1965, and a 1970 release
  'a-fiend-without-a-face', // MGM release, 1958
  'monster-on-campus', // Universal, 1958
  'frankenstein-1931-colorized', // Universal, 1931
  'ants-1977-retro-horror-movie-robert-foxworth-lynda-day-george-gerald-gordon', // network TV film, 1977
  'the-initation-of-sarah-1978', // network TV film, 1978
  'halloweenmovietheme', // 1978 film theme, posted to advertise pirate streams
  // Science fiction
  'flesh-gordon_202309', // 1974 sex comedy
  'wonderful-days-directors-cut', // 2003 release
  'day-the-earth-caught-fire', // British studio film, 1961
  'earth-vs-the-flying-saucers-color', // Columbia, 1956
  'gamma-people-1956-colorized', // Columbia, 1956
  'hand-of-death-1962', // Fox, 1962
  // Film noir
  '1947calcuttacalcutajohnfarrow', // Paramount, 1947
  '1945-the-lost-weekend-dias-sin-huella-billy-wilder-vose', // Paramount, 1945
  'fallenangel1945_202002', // Fox, 1945
  'nightandthecity1950', // Fox, 1950
  'moonrise1948_202002', // Republic, 1948
  'mysterious-intruder-restored-colorized-1946-film-noir-imdb-score-6.3', // Columbia, 1946
  'johnny-o-clock', // Columbia, 1947
  'johnny-oclock-1947-restored-movie-720p-hd', // Columbia, 1947
  'la-mascara-de-fuego-1941-vose-sellada', // Columbia, 1941 (The Face Behind the Mask)
  '1956-autumn-leaves-hojas-de-otono-robert-aldrich-vose', // Columbia, 1956
  'pushover-1954-restored-movie-720p-hd', // Columbia, 1954
  'gilda-1946-restored-movie-720p-hd', // Columbia, 1946
  'los-asesinos-1946-vose', // Universal, 1946 (The Killers)
  'i-was-a-shoplifter-1950_202409', // Universal, 1950
  'running-wild-1955', // Universal, 1955
  'the-october-man-1947-colorized-movie-576p-sd', // Rank, 1947
  // Comedy
  'keeping-mum-dvdrip', // 2005 release, DVD rip
  'armed-and-dangerous-1986_202510', // Columbia, 1986
  'doctor_20250422', // Italian release, 1979
  'Dr.OfSea', // Rank, 1955
  'SoTheyWereMarried', // Columbia, 1936
  // Westerns
  'stagecoach-1939_202410', // United Artists, 1939
  'videoplayback_20211216_2303', // Mexican release, 1976
]

export const config: CuratorConfig = {
  searchRows: 60,
  defaultMaxItems: 30,
  minDurationSec: 60,
  maxDurationSec: 8 * 60 * 60,
  requestDelayMs: 100,
  concurrency: 6,
  exclude: [
    'ReneFielding', // not an exercise video
    'christmas-eves-d.-d.-teoli-jr.-a.-c.', // adult
    'CherryKnight', // adult
    'stripper_variety_girls', // adult
  ],
  // Commercial TV and films that came marked as free to share, by someone who
  // plainly couldn't say so.
  grey: [
    'CherylShuman_ChristmasinAppalachiawithCharlesKuraltCherylShuman_ChristmasinAppalachi',
    'halloween.ii.2009.1080p.brrip.x264.yify',
    'adisneyhalloween1983',
    'halloween-cartoons-1985',
    'gilda-1946-restored-movie-720p-hd',
    'cruis-n-world-nintendo-64-n-64-pal-60-gameplay-full-demostration-attract-mode-re',
    '83826165',
    '83832138',
    '87443344',
    '87564780',
    'wwe-velocity-january-4-2003-hallo-riched-480p-h-264-youtube',
    'wwe-velocity-may-24-2003-hallo-riched-480p-h-264-youtube',
    'wwe-velocity-september-18-2004-hallo-riched-480p-h-264-youtube',
    'feasting.on.waves',
    'iron-chef-s01-vostfr-1080p-hdlight-x265_',
    'cn-july-13-2004',
    'camp-lazlo-s-03-e-01-hello-summer-goodbye-camp-301',
    'pokemon-indigo-league-season-1-1998',
    'jbvo-episodes_202405',
    'Supaidman',
    'flavor-of-love-season-1-episode-1-reality-tv-full-episodes-480p',
    'rock-of-love-charm-school-s-01-e-01',
  ],
  channels: [
    // ---- Tentpoles ----
    {
      id: 'prelinger',
      name: 'Prelinger Archives',
      number: 2,
      tier: 'clean',
      description: 'Vintage industrial, educational and ephemeral films.',
      search: { query: 'collection:prelinger AND mediatype:movies', sort: 'downloads desc' },
      trustSource: true,
      maxItems: 60,
    },
    {
      id: 'saturday-morning',
      name: 'Saturday Morning Cartoons',
      number: 3,
      tier: 'clean',
      description: 'A hand-picked looping block of public-domain cartoons.',
      include: [
        'superman_the_mechanical_monsters',
        'popeye_shuteye_popeye',
        'bb_snow_white',
        'mighty_mouse_wolf_wolf',
        'woody_woodpecker_pantry_panic',
        'felix_the_cat_the_goos_that_laid_the_golden_egg',
        'popeye_private_eye_popeye',
        'bb_minnie_the_moocher',
        'superman_electric_earthquake',
        'FLIP_FROG-FIDDLESTICKS',
        'noveltoon_casper_tfg_theres_good_boos_tonight',
        'popeye_i_dont_scare',
        'bb_betty_in_blunderland',
        'the_new_three_stooges_dinopoodi',
        'superman_eleventh_hour',
        'little_lulu_bargain_counter_attack',
        'popeye_fright_to_the_finish',
        'bb_be_human',
        'the_cobweb_hotel',
        'gabby_alls_well',
      ],
      breaks: { every: 4 },
    },
    {
      id: 'public-access',
      name: 'Public Access',
      number: 4,
      tier: 'grey',
      description: 'Found footage, cable access and community television oddities.',
      include: [
        'TheHypnoticEyeEpisode1',
        'TheHypnoticEyeEpisode2',
        'CountrockulasTheaterForTheInsaneEpisode4',
        'TheHypnoticEyeEpisode3',
        'LNT_TheAngryRedPlanet',
        'TheHypnoticEyeEpisode4',
        'TheHypnoticEyeEpisode5',
        'TheHypnoticEyeEpisode6',
        'thegreatsatanatlarge',
        'AV_126_127-BOYS_FOR_SALE',
        'AV_483_484-THE_MAFIA_THE_CIA_AND_GEORGE_BUSH',
        'haunted_indiana',
        'vgam-ep-12',
        'AV_179-THE_WAR_GAME-_THE_REALITY_OF_NUCLEAR_WAR',
        'public-access-prank-calls',
        'AV_363_364-JFK_ASSASSINATION_UPDATE',
        'bcatvma-BCAT_Cinema_Series_-_Cloudy_with_a_Chance_of_Meatballs_2009',
        'CARTOONCONTROLROOMPRESENTSPUBLICACCESSPUBLICDOMAINANIMATIONAnimation',
        'scatv-157_SomervilleHigh_1984',
        'ah_media_lab_story_short_show',
        'ah_media_lab_wonderful_world_of_watercolor',
        'cccmcma-The_Marsh-Man_of_Cape_Cod',
        'berkleypatvpromo',
        'scatv-114_AdultHalloweenLoop_1994',
      ],
    },
    {
      id: 'creature-features',
      name: 'Creature Features',
      number: 5,
      tier: 'clean',
      description: 'Horror, monster and sci-fi movies, mostly public domain.',
      search: { query: 'collection:feature_films AND mediatype:movies AND subject:horror' },
      exclude: notPublicDomain,
    },
    {
      id: 'christmas',
      name: 'Christmas',
      number: 6,
      tier: 'grey',
      description: 'Holiday specials and films, year-round.',
      search: { query: 'mediatype:movies AND subject:christmas', sort: 'downloads desc' },
      maxItems: 20,
      breaks: { every: 3, label: 'HOLIDAY CARD' },
    },
    {
      id: 'halloween',
      name: 'Halloween',
      number: 7,
      tier: 'grey',
      description: 'Halloween specials and spooky shorts, year-round.',
      search: { query: 'mediatype:movies AND subject:halloween', sort: 'downloads desc' },
      maxItems: 20,
      breaks: { every: 3, label: 'HOLIDAY CARD' },
    },

    // ---- Cartoons & movies ----
    {
      id: 'classic-cartoons',
      name: 'Classic Cartoons',
      number: 8,
      tier: 'clean',
      description: 'Betty Boop, Popeye, Felix and other public-domain shorts.',
      search: { query: 'collection:classic_cartoons AND mediatype:movies' },
    },
    {
      id: 'nasa',
      name: 'NASA',
      number: 9,
      tier: 'clean',
      description: 'Public-domain spaceflight and science footage.',
      search: { query: 'collection:nasa AND mediatype:movies', sort: 'downloads desc' },
      trustSource: true,
    },
    {
      id: 'sci-fi',
      name: 'Sci-Fi Cinema',
      number: 10,
      tier: 'clean',
      description: 'Classic science-fiction feature films.',
      search: { query: 'collection:feature_films AND mediatype:movies AND subject:"science fiction"' },
      exclude: notPublicDomain,
    },
    {
      id: 'film-noir',
      name: 'Film Noir',
      number: 11,
      tier: 'clean',
      description: 'Crime, shadows and double-crosses.',
      search: { query: 'collection:feature_films AND mediatype:movies AND subject:"film noir"' },
      exclude: notPublicDomain,
    },
    {
      id: 'comedy-classics',
      name: 'Comedy Classics',
      number: 12,
      tier: 'clean',
      description: 'Keaton, Chaplin, Laurel & Hardy, the Three Stooges and more.',
      search: { query: 'collection:feature_films AND mediatype:movies AND subject:comedy' },
      exclude: notPublicDomain,
    },
    {
      id: 'westerns',
      name: 'Westerns',
      number: 13,
      tier: 'clean',
      description: 'Public-domain oaters and frontier films.',
      search: { query: 'collection:feature_films AND mediatype:movies AND subject:western' },
      exclude: notPublicDomain,
    },
    {
      id: 'cult-b',
      name: 'Cult & B-Movies',
      number: 14,
      tier: 'grey',
      description: 'Exploitation, grindhouse and gloriously bad movies.',
      search: { query: 'collection:feature_films AND mediatype:movies AND (subject:exploitation OR subject:cult)' },
    },
    {
      id: 'looney-tunes',
      name: 'Looney Tunes',
      number: 15,
      tier: 'grey',
      description: 'Looney Tunes, Merrie Melodies and Warner-era theatrical cartoons.',
      search: { query: 'mediatype:movies AND (subject:looney OR subject:"merrie melodies" OR subject:"bugs bunny" OR subject:"warner bros")' },
    },

    // ---- TV blocks ----
    {
      id: 'classic-tv',
      name: 'Classic TV Drama',
      number: 16,
      tier: 'grey',
      description: 'Early television drama and anthology episodes.',
      search: { query: 'collection:television AND mediatype:movies AND (subject:dragnet OR subject:bonanza OR subject:"lone ranger")' },
    },
    {
      id: 'game-shows',
      name: 'Game Show Network',
      number: 17,
      tier: 'grey',
      description: 'Retro game shows and panel shows.',
      search: { query: 'collection:television AND mediatype:movies AND subject:"game show"' },
    },
    {
      id: 'retro-sports',
      name: 'Retro Sports',
      number: 18,
      tier: 'grey',
      description: 'Classic boxing, baseball, basketball and football.',
      include: [
        'MuhammadAliVsSonnyListon',
        'MaxBaerVsJamesBraddock',
        'Gilette-Cavalcade-of-Sports_Marciano-vs-Walcott_3D',
        'Jackie_Robinson_Story_The',
        'ken-burns-baseball-parts-1-and-2',
        'Magicint1955',
        '2005-world-series-collection',
        '1986-playoffs-round-1-game-2-chicago-bulls-boston-celtics',
        '81nbafinalsgm6',
        '87-nba-finals-game-4',
        '1983-nba-asg-and-anthem-2.13.83',
        'vhs-42-1990-nba-pistons-versus-bulls-game-1-3',
        'michael-jordan-come-fly-with-me-1990',
        'CEP480',
        'dvd-transfer-34',
        'dvd-transfer-17',
        'dvd-transfer-51',
      ],
    },
    {
      id: 'late-night',
      name: 'Late Night',
      number: 19,
      tier: 'grey',
      description: 'Talk shows and late-night oddities.',
      search: { query: 'collection:television AND mediatype:movies AND (subject:"late night" OR subject:talk)' },
      maxItems: 20,
    },
    {
      id: 'toonami-anime',
      name: 'Toonami / Anime',
      number: 20,
      tier: 'grey',
      description: 'Action anime and the Toonami block — DBZ, Gundam, Bebop and more.',
      // Hand-curated: collection:anime is dominated by NSFW/junk uploads.
      include: [
        'dbz-westwood-remaster',
        'dbkai',
        'dbz-kai-nick',
        'super-dragon-ball-heroes-all-episodes',
        'anime-yu-yu-hakusho',
        'mobile-suit-gundam0079',
        'zeta-gundam-720p-eng-sub',
        'cowboy-bebop-the-movie',
        'astro-boy-1963',
        'Sailor-Moon-Dic-Dub-English-DVD-H264',
        'adult-swim-action',
      ],
    },

    // ---- Educational & documentary ----
    {
      id: 'nature',
      name: 'Nature & Wildlife',
      number: 21,
      tier: 'clean',
      description: 'Nature and wildlife documentaries and travelogues.',
      search: { query: 'collection:prelinger AND mediatype:movies AND subject:nature' },
      trustSource: true,
    },
    {
      id: 'newsreels',
      name: 'Newsreels & History',
      number: 22,
      tier: 'clean',
      description: 'Historical newsreels and documentary footage.',
      search: { query: 'mediatype:movies AND subject:newsreel' },
      exclude: ['funny_or_die_video_7b0ccac144'], // 2008 comedy sketch, not a newsreel
    },
    {
      id: 'avgeeks',
      name: 'AV Geeks',
      number: 23,
      tier: 'clean',
      description: 'Classroom films and educational shorts.',
      search: { query: 'collection:avgeeks AND mediatype:movies' },
      trustSource: true,
    },
    // ---- Weird & oddities ----
    {
      id: 'local-news',
      name: 'Local News & Weather',
      number: 24,
      tier: 'grey',
      description: 'Small-town news, weather and broadcast oddities.',
      search: { query: 'collection:television AND mediatype:movies AND subject:"local news"' },
    },
    {
      id: 'vhs-oddities',
      name: 'VHS Oddities',
      number: 25,
      tier: 'clean',
      description: 'Weird instructional, safety and training films.',
      search: { query: 'collection:prelinger AND mediatype:movies AND (subject:training OR subject:safety)' },
      trustSource: true,
    },
    {
      id: 'commercials',
      name: 'Classic Commercials',
      number: 26,
      tier: 'grey',
      description: 'Vintage advertising and commercial breaks.',
      search: { query: 'collection:classic_tv_commercials AND mediatype:movies', sort: 'downloads desc' },
    },
    {
      id: 'home-movies',
      name: 'Home Movies',
      number: 27,
      tier: 'grey',
      description: 'Amateur film and family home movies.',
      search: { query: 'mediatype:movies AND subject:"home movie"' },
    },

    // ---- Government, tech & early computer ----
    {
      id: 'government-military',
      name: 'Government & Military',
      number: 28,
      tier: 'clean',
      description: 'Public-domain government and military training films.',
      search: { query: 'collection:prelinger AND mediatype:movies AND subject:military' },
      trustSource: true,
    },
    {
      id: 'early-cgi',
      name: 'Early CGI',
      number: 29,
      tier: 'clean',
      description: 'Early computer graphics, demoscene and animation demos.',
      search: { query: 'mediatype:movies AND subject:demoscene' },
    },
    {
      id: 'computer-chronicles',
      name: 'Computer Chronicles',
      number: 30,
      tier: 'grey',
      description: 'Early personal-computing television.',
      search: { query: 'collection:computerchronicles AND mediatype:movies' },
    },

    // ---- Lifestyle ----
    {
      id: 'cooking',
      name: 'Cooking',
      number: 31,
      tier: 'grey',
      description: 'Vintage cooking shows and kitchen instruction.',
      search: { query: 'mediatype:movies AND (subject:cooking OR subject:cookery)' },
    },
    {
      id: 'aerobics',
      name: '80s Aerobics',
      number: 32,
      tier: 'grey',
      description: 'Leg warmers, leotards and vintage exercise videos.',
      search: { query: 'mediatype:movies AND (subject:aerobics OR subject:exercise)' },
      maxItems: 20,
    },
    {
      id: 'travel',
      name: 'Travel & Tourism',
      number: 33,
      tier: 'clean',
      description: 'Mid-century travelogues and tourism films.',
      search: { query: 'collection:prelinger AND mediatype:movies AND (subject:travel OR subject:travelogue)' },
      trustSource: true,
    },

    // ---- Grey soul tentpoles ----
    {
      id: 'twilight-zone',
      name: 'Twilight Zone',
      number: 34,
      tier: 'grey',
      description: 'Twilight Zone, Outer Limits and sci-fi anthology episodes.',
      search: { query: 'collection:television AND mediatype:movies AND (subject:"twilight zone" OR subject:"outer limits" OR subject:"one step beyond")' },
    },
    {
      id: 'wrestling',
      name: 'Classic Wrestling',
      number: 35,
      tier: 'grey',
      description: 'Territory-era and classic pro-wrestling tapes.',
      search: { query: 'collection:television AND mediatype:movies AND (subject:wrestling OR subject:wwf OR subject:wwe OR subject:"world class")' },
    },

    // ---- Music ----
    {
      id: 'music-videos',
      name: 'Music Videos',
      number: 36,
      tier: 'grey',
      description: 'MTV off a VHS — music videos, VJ loops and MTV recordings.',
      include: [
        'vts-01-1_20201110_2126',
        's-7-ep-41-beavis-butthead-are-dead',
        'beavis-and-butthead-king-turd-collection',
        'ANALOG_RECYCLING_VJ_LOOPS',
        'VJ_Clips_By_Mo_Selle_V.2',
        'thebanglesgreatestvideohits',
        'video-hits',
        'videohits86to96',
        'video-hits-1992',
        'video-hits-sunday-basketball-partial-ads-10-1993',
        'video-hits-2',
        'aeonfluxfullseries',
      ],
    },

    // ---- Friends' requests ----
    {
      id: 'food-network',
      name: 'Food Network',
      number: 37,
      tier: 'grey',
      description: '90s Food Network — Unwrapped, Iron Chef, Good Eats, Diners Drive-Ins and Dives.',
      include: [
        'unwrapped-s-01-e-01-bubble-gum-unwrapped',
        'unwrapped-s-02-some-episodes',
        'unwrapped-s-03-some-episodes',
        'unwrapped-s-04-some-episodes',
        'unwrapped-s-05-some-episodes_202404',
        'diners-drive-ins-and-dives-d-1',
        'good-eats-thanksgiving-webisodes',
        'feasting.on.waves',
        'iron-chef-s01-vostfr-1080p-hdlight-x265_',
        'RyourinoTetsujinEps0118',
        'iron-chef-digitaldistractions',
        'season-4-episode-01-iron-chef-michiba-spotlight',
        'food-channel-vhs',
        'Emeril_2001',
      ],
    },
    {
      id: 'cartoon-network',
      name: 'Cartoon Network',
      number: 38,
      tier: 'grey',
      description: '90s/2000s Cartoon Network — shows and VHS blocks with bumps and commercials.',
      include: [
        'CCF-2000',
        'cartoon-network-tape',
        'SmokesVHSTape1036',
        'cn-july-13-2004',
        '2025-03-18-19-23-42',
        'cartoon-network-2002-11-14-commercials-bumps-credits',
        'courage-the-cowardly-dog-1080p-ai-upscale',
        'powerpuff-girls-complete-series',
        'ed-edd-n-eddy-full-series-1999-2009',
        'cow-and-chicken-s-01-e-02-the-girls-bathroom-480p-dvdrip_202411',
        'fred-last-of-the-idiots',
        'camp-lazlo-s-03-e-01-hello-summer-goodbye-camp-301',
        'fosters.-home.-for.-imaginary.-friends.-s-05-e-05.1080p.-webrip.x-265-hi-qve',
        'SittingDucks',
        'The-Secret-Saturdays',
        'pokemon-indigo-league-season-1-1998',
        'cartoonnetworkcity',
        'dvd-video-recording-title-1_202303',
        'CCFPromoTape',
        'jbvo-episodes_202405',
      ],
    },

    // ---- More friends' requests ----
    {
      id: 'superheroes',
      name: 'Superheroes',
      number: 39,
      tier: 'grey',
      description: 'Batman, Spider-Man, Superman and the classic heroes.',
      include: [
        'BatmanTASFull',
        'dc-batman-beyond-1999-season-one_202309',
        'the-batman-03x-01',
        'spider-mantheanimatedseries',
        'Spider-Man-67-Collection',
        'marvel-super-heroes',
        'Supaidman',
        'Superman-1941',
        'Superman_The_Magnetic_Telescope',
        'SupermanBillionDollarLimited',
        'TheAdventuresOfCaptainMarvelSerial194112Chapters',
        'x44az75',
        'super-amigos-1a-a-4a-temporada',
      ],
    },
    {
      id: 'nickelodeon',
      name: 'Nickelodeon',
      number: 40,
      tier: 'grey',
      description: 'Rugrats, Ren & Stimpy, SpongeBob and full Nick blocks.',
      include: [
        'rugratsilikeyou2000vhs',
        'the-ren-and-stimpy-show-season-3',
        'ren-stimpy-commentaries-three-half_202205',
        'StimpysCartoonShow',
        'please-stand-by-video-effect_202409',
        'bluescluesvhscollection',
        'magentacomesover2000vhs',
        'little-bill-complete-series',
        'nickelodeon-march-1st-2002-woc',
        'MP2Sep231939200Mpeg2video',
        'tape5_201908',
        'youtube-8rQYE-JXmss',
      ],
    },
    {
      id: 'trashy-reality',
      name: 'Trashy 2000s Reality',
      number: 41,
      tier: 'grey',
      description: 'The Simple Life, Viva La Bam, Jackass and the VH1 "of Love" era.',
      include: [
        'the-simple-life-season-1-5-complete-series',
        'bams-unholy-union-d-2',
        'viva-la-bam-season-1-5-complete-series',
        'viva_la_bam.2x01.castle_bam.dvdrip_xvid-fov',
        'viva-la-bam-s4-s5',
        'ds-store_202207',
        'mtv-cribs-chyna-usher-tony-hawk-1',
        'cribs-evil-jared',
        'flavor-of-love-season-1-episode-1-reality-tv-full-episodes-480p',
        'rock-of-love-charm-school-s-01-e-01',
        'perrin-spouses',
        'the-real-world-reunion-2000',
        'mtv-april-25-2004',
      ],
    },
  ],
}
