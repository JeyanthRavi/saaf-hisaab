"""No external API calls or recordings are used in these tests."""
import base64
from contextlib import contextmanager
import io
import json
from pathlib import Path
import struct
import tempfile
import threading
import unittest
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
import wave

import speech_server as speech


def wav_bytes(*, rate=16000, channels=1, width=2, seconds=.4, silent=False):
    output = io.BytesIO()
    count = int(rate * seconds)
    samples = b''.join(struct.pack('<h', 0 if silent else (1200 if index % 20 < 10 else -1200)) for index in range(count * channels))
    if width == 1:
        samples = bytes([128 if silent else 180] * count * channels)
    with wave.open(output, 'wb') as file:
        file.setnchannels(channels)
        file.setsampwidth(width)
        file.setframerate(rate)
        file.writeframes(samples)
    return output.getvalue()


def payload(audio=None, language='en'):
    return {'audio': base64.b64encode(audio if audio is not None else wav_bytes()).decode(), 'language': language}


class ValidationTests(unittest.TestCase):
    def test_valid_wav_languages(self):
        for language in ['en', 'hi', 'ta', 'auto']:
            with self.subTest(language=language):
                audio, detected = speech.validate_payload(payload(language=language))
                self.assertTrue(audio.startswith(b'RIFF'))
                self.assertEqual(detected, language)

    def test_rejects_non_objects_bad_types_and_language(self):
        for value in [None, [], {'audio': 1}, {'audio': 'bad!'}, payload(language='xx'), {**payload(), 'key': 'private'}]:
            with self.subTest(value=type(value).__name__):
                with self.assertRaises(speech.SpeechError):
                    speech.validate_payload(value)

    def test_rejects_wrong_format_duration_silence_and_truncation(self):
        for audio in [b'not-wav', wav_bytes(rate=8000), wav_bytes(channels=2), wav_bytes(width=1), wav_bytes(seconds=.1), wav_bytes(seconds=60.1), wav_bytes(silent=True), wav_bytes()[:-200]]:
            with self.subTest(length=len(audio)):
                with self.assertRaises(speech.SpeechError):
                    speech.validate_payload(payload(audio))

    def test_rejects_oversized_encoded_audio(self):
        with self.assertRaises(speech.SpeechError) as error:
            speech.validate_payload({'audio': 'A' * speech.MAX_BODY_BYTES, 'language': 'en'})
        self.assertEqual(error.exception.status, 413)


class ProviderTests(unittest.TestCase):
    def settings(self, provider='wispr', key='private-example-key'):
        return speech.Settings(provider=provider, wispr_key=key, model_dir=Path('/unused'))

    def test_wispr_missing_key_never_falls_back_or_calls_upstream(self):
        with patch.object(speech, 'urlopen') as upstream, patch.object(speech, 'transcribe_local') as local:
            with self.assertRaises(speech.SpeechError) as error:
                speech.transcribe(wav_bytes(), 'en', self.settings(key=''))
            self.assertEqual(error.exception.status, 503)
            upstream.assert_not_called()
            local.assert_not_called()

    def test_wispr_uses_official_body_auth_and_timeout(self):
        answer = MagicMock()
        answer.__enter__.return_value = answer
        answer.read.return_value = json.dumps({'text': 'Received five hundred rupees.', 'detected_language': 'en'}).encode()
        audio = wav_bytes()
        with patch.object(speech, 'urlopen', return_value=answer) as upstream:
            result = speech.transcribe(audio, 'en', self.settings())
        request = upstream.call_args.args[0]
        body = json.loads(request.data)
        self.assertEqual(request.full_url, speech.WISPR_ENDPOINT)
        self.assertEqual(request.get_header('Authorization'), 'Bearer private-example-key')
        self.assertEqual(body['audio'], base64.b64encode(audio).decode())
        self.assertEqual(body['language'], ['en'])
        self.assertEqual(body['context']['app'], {'name': 'Saaf Hisaab', 'type': 'other'})
        self.assertEqual(body['context']['dictionary_context'], ['Meena', 'Sharma', 'Iyer', 'Khan'])
        self.assertEqual(upstream.call_args.kwargs['timeout'], 40)
        self.assertEqual(result, {'text': 'Received five hundred rupees.', 'provider': 'wispr', 'language': 'en'})

    def test_auto_omits_forced_wispr_language(self):
        answer = MagicMock()
        answer.__enter__.return_value = answer
        answer.read.return_value = b'{"text":"Done","detected_language":"hi"}'
        with patch.object(speech, 'urlopen', return_value=answer) as upstream:
            speech.transcribe(wav_bytes(), 'auto', self.settings())
        self.assertNotIn('language', json.loads(upstream.call_args.args[0].data))

    def test_upstream_errors_never_expose_keys_or_response_body(self):
        errors = [HTTPError(speech.WISPR_ENDPOINT, 401, 'private-example-key', {}, io.BytesIO(b'private-example-key')), URLError('private-example-key'), TimeoutError('private-example-key')]
        for error in errors:
            with self.subTest(error=type(error).__name__), patch.object(speech, 'urlopen', side_effect=error):
                with self.assertRaises(speech.SpeechError) as result:
                    speech.transcribe(wav_bytes(), 'en', self.settings())
                self.assertNotIn('private-example-key', result.exception.message)

    def test_status_does_not_leak_key_and_explicit_provider_is_required(self):
        status = speech.provider_status(self.settings())
        self.assertEqual(status['provider'], 'wispr')
        self.assertTrue(status['wisprConfigured'])
        self.assertNotIn('private-example-key', json.dumps(status))
        self.assertFalse(speech.provider_status(self.settings(key=''))['ready'])
        self.assertFalse(speech.provider_status(self.settings(provider='invalid'))['ready'])

    def test_local_status_requires_dependencies_and_complete_cache(self):
        with tempfile.TemporaryDirectory() as folder:
            settings = speech.Settings(provider='local', wispr_key='', model_dir=Path(folder))
            with patch.object(speech, 'local_dependencies_available', return_value=True):
                self.assertFalse(speech.provider_status(settings)['ready'])
                for name in ['model.bin', 'config.json', 'tokenizer.json', 'vocabulary.json']:
                    (Path(folder) / name).write_text('{}')
                self.assertTrue(speech.provider_status(settings)['ready'])
            with patch.object(speech, 'local_dependencies_available', return_value=False):
                self.assertFalse(speech.provider_status(settings)['ready'])

    def test_local_transcription_joins_segments_and_keeps_provider_honest(self):
        model = MagicMock()
        model.transcribe.return_value = (iter([type('Segment', (), {'text': ' Extra dinner.'})(), type('Segment', (), {'text': ' Four hundred rupees.'})()]), type('Info', (), {'language': 'en'})())
        with patch.object(speech, 'get_local_model', return_value=model):
            result = speech.transcribe(wav_bytes(), 'auto', self.settings(provider='local'))
        self.assertEqual(result, {'text': 'Extra dinner. Four hundred rupees.', 'provider': 'local', 'language': 'en'})
        self.assertIsNone(model.transcribe.call_args.kwargs['language'])
        self.assertTrue(model.transcribe.call_args.kwargs['vad_filter'])
        self.assertEqual(model.transcribe.call_args.kwargs['beam_size'], 5)
        samples = model.transcribe.call_args.args[0]
        self.assertEqual(samples.dtype.name, 'float32')
        self.assertEqual(len(samples), 6400)
        self.assertAlmostEqual(float(samples[0]), 1200 / 32768)


@contextmanager
def running_server(settings):
    server = speech.ThreadingHTTPServer(('127.0.0.1', 0), speech.make_handler(settings))
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    try:
        yield f'http://127.0.0.1:{server.server_port}'
    finally:
        server.shutdown()
        server.server_close()
        worker.join(timeout=2)


class HTTPBoundaryTests(unittest.TestCase):
    def test_rejects_malicious_origins_hosts_and_large_bodies(self):
        settings = speech.Settings(provider='wispr', wispr_key='', model_dir=Path('/unused'))
        with running_server(settings) as base:
            for headers, body, expected in [
                ({'Origin': 'https://evil.example'}, b'{}', 403),
                ({'Origin': 'null'}, b'{}', 403),
                ({'Host': 'attacker.example'}, b'{}', 403),
                ({'Content-Length': str(speech.MAX_BODY_BYTES + 1)}, b'{}', 413),
            ]:
                request = Request(base + '/api/speech/transcribe', data=body, headers={'Content-Type': 'application/json', **headers})
                with self.subTest(headers=headers), self.assertRaises(HTTPError) as error:
                    urlopen(request, timeout=3)
                self.assertEqual(error.exception.code, expected)

    def test_status_and_cors_then_missing_key_503(self):
        settings = speech.Settings(provider='wispr', wispr_key='', model_dir=Path('/unused'))
        with running_server(settings) as base:
            request = Request(base + '/api/speech/status', headers={'Origin': 'http://127.0.0.1:5173'})
            with urlopen(request, timeout=3) as response:
                self.assertEqual(response.headers['Access-Control-Allow-Origin'], 'http://127.0.0.1:5173')
                self.assertFalse(json.loads(response.read())['ready'])
            request = Request(base + '/api/speech/transcribe', data=json.dumps(payload()).encode(), headers={'Content-Type': 'application/json'})
            with self.assertRaises(HTTPError) as error:
                urlopen(request, timeout=3)
            self.assertEqual(error.exception.code, 503)
            self.assertNotIn('private', error.exception.read().decode())


if __name__ == '__main__':
    unittest.main()
