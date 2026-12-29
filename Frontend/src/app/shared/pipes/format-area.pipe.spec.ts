import { FormatAreaPipe } from './format-area.pipe';

describe('FormatAreaPipe', () => {
  const pipe = new FormatAreaPipe();

  it('should return em-dash for null or undefined', () => {
    expect(pipe.transform(null)).toBe('—');
    expect(pipe.transform(undefined)).toBe('—');
  });

  it('should format square meters below 10000 m²', () => {
    expect(pipe.transform(450.4)).toBe('450 m²');
  });

  it('should format hectares for 10000 m² and above', () => {
    expect(pipe.transform(15000)).toBe('1.50 ha');
  });

  it('should keep m² when useHectares is false', () => {
    expect(pipe.transform(15000, false)).toBe('15000 m²');
  });
});
