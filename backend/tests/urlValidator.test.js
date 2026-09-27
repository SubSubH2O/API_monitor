const { isValidUrl, isPrivateIP } = require('../src/utils/urlValidator');

describe('URL Validator Unit Tests (SSRF & Syntax Protection)', () => {
  describe('isPrivateIP()', () => {
    it('should identify loopback IP (127.0.0.1) as private', () => {
      expect(isPrivateIP('127.0.0.1')).toBe(true);
    });

    it('should identify Class A private IP (10.0.0.1) as private', () => {
      expect(isPrivateIP('10.0.0.1')).toBe(true);
    });

    it('should identify Class B private IP (172.16.0.1) as private', () => {
      expect(isPrivateIP('172.16.0.1')).toBe(true);
    });

    it('should identify Class C private IP (192.168.1.1) as private', () => {
      expect(isPrivateIP('192.168.1.1')).toBe(true);
    });

    it('should identify Cloud Metadata IP (169.254.169.254) as private', () => {
      expect(isPrivateIP('169.254.169.254')).toBe(true);
    });

    it('should identify unspecified IP (0.0.0.0) as private', () => {
      expect(isPrivateIP('0.0.0.0')).toBe(true);
    });

    it('should identify IPv6 loopback (::1) as private', () => {
      expect(isPrivateIP('::1')).toBe(true);
    });

    it('should identify public IP (8.8.8.8) as NOT private', () => {
      expect(isPrivateIP('8.8.8.8')).toBe(false);
    });

    it('should identify public IP (93.184.216.34) as NOT private', () => {
      expect(isPrivateIP('93.184.216.34')).toBe(false);
    });
  });

  describe('isValidUrl()', () => {
    it('should accept valid public HTTPS URL', async () => {
      await expect(isValidUrl('https://example.com')).resolves.not.toThrow();
    });

    it('should accept valid public HTTP URL', async () => {
      await expect(isValidUrl('http://example.com')).resolves.not.toThrow();
    });

    it('should reject malformed URL string (400)', async () => {
      await expect(isValidUrl('not-a-valid-url')).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('Invalid URL format'),
      });
    });

    it('should reject non-http/https protocols like ftp:// (400)', async () => {
      await expect(isValidUrl('ftp://example.com/file.txt')).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('Invalid URL protocol'),
      });
    });

    it('should reject localhost (400)', async () => {
      await expect(isValidUrl('http://localhost:3000')).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('private IP address'),
      });
    });

    it('should reject 127.0.0.1 (400)', async () => {
      await expect(isValidUrl('http://127.0.0.1:8080')).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('private IP address'),
      });
    });

    it('should reject private LAN IP 192.168.1.1 (400)', async () => {
      await expect(isValidUrl('http://192.168.1.1')).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('private IP address'),
      });
    });

    it('should reject AWS metadata endpoint 169.254.169.254 (400)', async () => {
      await expect(isValidUrl('http://169.254.169.254/latest/meta-data/')).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('private IP address'),
      });
    });

    it('should reject unresolvable or non-existent domains (400)', async () => {
      await expect(isValidUrl('https://offline-fake-domain-xyz987654321.org')).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('Unable to resolve host or domain does not exist'),
      });
    });
  });
});
