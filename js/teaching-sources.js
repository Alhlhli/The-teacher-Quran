'use strict';

// The old MP3Quran files for chapter 3 omit passages. Keep separate cache keys.
const TEACHING_SOURCES = Object.freeze({
  minshawi_003: {url:'https://download.quranicaudio.com/qdc/siddiq_minshawi/kids_repeat/3.mp3', cache:'minshawi-kids'},
  abdulbari_003: {url:'https://media.assabile.com/assabile/recitations_7892537823/mp3/abdul-bari-mohammed/abdul-bari-mohammed-003-al-i-mran-26784-9348.mp3', cache:'abdulbari-assabile', proxy:'api/teaching/abdulbari/003.mp3'}
});
if (typeof module !== 'undefined') module.exports = TEACHING_SOURCES;
