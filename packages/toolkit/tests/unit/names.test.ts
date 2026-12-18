import { describe, expect, it } from "vite-plus/test";
import { nameMatch, nameWords } from "../../src/workflows/names.ts";

const match = (query: string, name: string): number | undefined =>
  nameMatch(nameWords(query), nameWords(name));

describe("name matching", () => {
  it("ignores case and word order", () => {
    expect(match("petrov IVAN", "Ivan Petrov")).toBe(0);
    expect(match("Ivan Petrov", "Petrov Ivan")).toBe(0);
  });

  it("ranks the same words, then whole words, then starts of words, then a longer query", () => {
    expect(match("Ivan Petrov", "Ivan Petrov")).toBe(0);
    expect(match("Petrov", "Ivan Petrov")).toBe(1);
    expect(match("Iv Pet", "Ivan Petrov")).toBe(2);
    expect(match("Ivan Ivanovich Petrov", "Ivan Petrov")).toBe(3);
  });

  it("finds a name that Redmine shows with an initial or one part only", () => {
    expect(match("Ivan Petrov", "Ivan P.")).toBe(3);
    expect(match("Ivan Petrov", "I. Petrov")).toBe(3);
    expect(match("Iv Petrov", "Ivan P.")).toBe(3);
    expect(match("Ivan Petrov", "Ivan")).toBe(3);
    expect(match("Jean-Pierre Dupont", "J.-P. Dupont")).toBe(3);
    expect(match("John Smith", "Smith, John")).toBe(0);
  });

  it("finds no one whose shown name only starts like a word of the query, or is initials alone", () => {
    expect(match("Anna Ivanova", "Ivan")).toBeUndefined();
    expect(match("Ivan Petrov", "Ivanov")).toBeUndefined();
    expect(match("Ivan Petrov", "Petr")).toBeUndefined();
    expect(match("Ivan Petrov", "P")).toBeUndefined();
    expect(match("Ivan Petrov", "I. P.")).toBeUndefined();
    expect(match("Petrov", "Ivan P.")).toBeUndefined();
  });

  it("finds a name that Redmine runs together only by its first part", () => {
    expect(match("Petrov", "PetrovIvan")).toBe(2);
    expect(match("Ivan Petrov", "PetrovIvan")).toBeUndefined();
    expect(match("Ivan", "PetrovIvan")).toBeUndefined();
  });

  it("ignores accents and other marks, in any script", () => {
    expect(match("Jose Garcia", "José García")).toBe(0);
    expect(match("семен петров", "Семён Петров")).toBe(0);
    expect(match("Семён", "Семен Петров")).toBe(1);
    expect(match("muller", "Hans Müller")).toBe(1);
    expect(match("ΜΑΡΊΑ", "Μαρία Παπαδοπούλου")).toBe(1);
  });

  it("spells in Latin the letters that have no accent to drop", () => {
    expect(nameWords("Łł Øø ẞß Iı Đđ Ðð Ħħ Ææ Œœ Þþ")).toEqual([
      "ll",
      "oo",
      "ssss",
      "ii",
      "dd",
      "dd",
      "hh",
      "aeae",
      "oeoe",
      "thth",
    ]);
    expect(match("lukasz", "Łukasz Nowak")).toBe(1);
    expect(match("ŁUKASZ", "lukasz nowak")).toBe(1);
    expect(match("soren", "Søren Holm")).toBe(1);
    expect(match("strauss", "Johann Strauß")).toBe(1);
    expect(match("isik", "Işık Yılmaz")).toBe(1);
    expect(match("dorde", "Đorđe Kovač")).toBe(1);
  });

  it("splits at punctuation but keeps an apostrophe inside a word, whichever apostrophe", () => {
    expect(nameWords("@jsmith")).toEqual(["jsmith"]);
    expect(nameWords("Jean-Pierre  Dupont")).toEqual(["jean", "pierre", "dupont"]);
    expect(match("oneil", "Mary O'Neil")).toBe(1);
    expect(match("O’Neil", "Mary O'Neil")).toBe(1);
    for (const query of ["Мар'яна", "Мар’яна", "Марʼяна", "Мар´яна", "Мар`яна", "маряна"]) {
      for (const name of ["Мар'яна Коваль", "Мар’яна Коваль", "Марʼяна Коваль"]) {
        expect(match(query, name), `${query} in ${name}`).toBe(1);
      }
    }
  });

  it("matches a word only from its start", () => {
    expect(match("van", "Ivan Petrov")).toBeUndefined();
    expect(match("王", "王小明")).toBe(2);
    expect(match("小明", "王小明")).toBeUndefined();
  });

  it("refuses a query with a word the name lacks, or a word twice", () => {
    expect(match("Ivan Sidorov", "Ivan Petrov")).toBeUndefined();
    expect(match("Ivan Ivan", "Ivan Petrov")).toBeUndefined();
    expect(match("I P Smith", "Ivan Petrov")).toBeUndefined();
    expect(match("Ivan", "Иван Петров")).toBeUndefined();
    expect(match("Ivan", "")).toBeUndefined();
    expect(match("...", "Ivan Petrov")).toBeUndefined();
  });

  it("pairs each word with a different one where taking the first fit would fail", () => {
    expect(match("A Ab", "Ab Ac")).toBe(2);
  });

  it("ends on a long query that almost fits, which trying every order would not", () => {
    const query = [...Array.from({ length: 99 }, () => "ab"), "z"];
    const name = Array.from({ length: 100 }, () => "ab");
    expect(nameMatch(query, name)).toBeUndefined();
  });
});
