---
id: char-pip
type: character
name: Pip
summary: Quick-footed fennec courier of the palace, Mr Camel's young friend and, after the Singing Well, an apprentice Well Warden.
race: fennec-folk
gender: female
occupation: Palace courier, then apprentice Well Warden
personality: Talks fast, runs faster, hates waiting, loves being right.
skills: Running, climbing, hearing very small sounds
home: place-camelamamm
born: "500"
status: alive
locations:
  - place: place-camelamamm
    from: "506"
fields:
  role: Companion
  specialPower: Hears very small sounds and climbs anything
  courage: 8
  wits: 6
  speed: 10
  playable: true
relations:
  - type: ally-of
    target: char-mr-camel
  - type: member-of
    target: fac-well-wardens
    from: "512"
visual:
  appearance: Fennec fox, sandy fur, enormous ears, bright amber eyes.
  build: Small (1.1 m), wiry.
  clothing: Blue courier sash with the palace seal, short boots, a satchel too big for her.
  palette: Sand, cobalt blue, white.
  features: A notch in her right ear from a wall she should not have climbed.
  props: Her courier satchel, always full of other people's letters.
picture:
  icon: elf-ear
  color: "#1f3f6b"
  accent: "#f4d9a8"
  image: images/char-pip/three-quarter.png
images:
  - file: images/char-pip/three-quarter.png
    view: three-quarter
    provenance:
      tool: Grok Bot image generation
      prompt: Painterly fantasy concept art of Pip, from its visual description
      date: "2026-11-05"
      rights: Made for the Lore-Forge sample world; under the same licence as the rest of the repository
---

Pip carries the Queen's letters across [[place-camelamamm|Camelamamm]] faster than anyone, mostly because she never uses the stairs. She thinks [[char-mr-camel|Mr Camel]] is far too slow, and she comes to his tea house every afternoon to tell him so.
