"""Loopback-only speech service. Recordings and transcripts stay in memory.

The default provider is local Whisper. Wispr is used only when explicitly selected
and supplied an approved developer API key; Flow Pro is not an API credential.
"""
from __future__ import annotations

from array import array
import base64
import binascii
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer as NativeHTTPServer
import importlib.util
import io
import json
import math
import os
from pathlib import Path
import socket
import sys
import threading
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener
import wave

PROJECT_DIR = Path(__file__).resolve().parent.parent
MAX_BODY_BYTES = 4 * 1024 * 1024
MAX_WAV_BYTES = 16000 * 2 * 60 + 64 * 1024
MIN_SECONDS = .2
MAX_SECONDS = 60
LANGUAGES = frozenset({'en', 'hi', 'ta', 'auto'})
ALLOWED_ORIGINS = frozenset({f'http://{host}:{port}' for host in ('127.0.0.1', 'localhost') for port in (5173, 4173)})
WISPR_ENDPOINT = 'https://platform-api.wisprflow.ai/api/v1/dash/api'
_MODEL = None
_MODEL_PATH = None
_MODEL_LOCK = threading.Lock()
_REQUEST_SLOTS = threading.BoundedSemaphore(2)
_LOCAL_LOAD_FAILED = False


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # An upstream redirect must never carry our Authorization header elsewhere.
        return None


urlopen = build_opener(NoRedirect()).open


@dataclass(frozen=True)
class Settings:
    provider: str = 'local'
    wispr_key: str = field(default='', repr=False)
    model_dir: Path = PROJECT_DIR / '.models' / 'base'

    @classmethod
    def from_env(cls):
        try:
            from dotenv import load_dotenv
            load_dotenv(PROJECT_DIR / '.env', override=False)
        except ImportError:
            pass
        return cls(
            provider=os.environ.get('SPEECH_PROVIDER', 'local').strip().lower(),
            wispr_key=os.environ.get('WISPR_API_KEY', '').strip(),
            model_dir=Path(os.environ.get('WHISPER_MODEL_DIR', str(PROJECT_DIR / '.models' / 'base'))).expanduser().resolve(),
        )


class SpeechError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def local_dependencies_available() -> bool:
    return importlib.util.find_spec('faster_whisper') is not None


def model_cached(directory: Path) -> bool:
    required = ['model.bin', 'config.json', 'tokenizer.json']
    return all((directory / name).is_file() for name in required) and any((directory / name).is_file() for name in ('vocabulary.json', 'vocabulary.txt'))


def provider_status(settings: Settings) -> dict:
    configured = bool(settings.wispr_key)
    if settings.provider == 'wispr':
        return {'provider': 'wispr', 'ready': configured, 'wisprConfigured': configured,
                'message': 'Wispr API configured; access is checked on the first request.' if configured else 'Wispr needs an approved developer API key. A Flow Pro subscription alone does not include API access.'}
    if settings.provider != 'local':
        return {'provider': 'local', 'ready': False, 'wisprConfigured': configured, 'message': 'Choose local or wispr as the speech provider.'}
    ready = local_dependencies_available() and model_cached(settings.model_dir) and not _LOCAL_LOAD_FAILED
    return {'provider': 'local', 'ready': ready, 'wisprConfigured': configured, 'model': 'Whisper base · on this computer',
            'message': 'Local speech is ready. Audio stays on this computer.' if ready else 'Local speech is not ready. Install the speech dependencies and download the model, then restart the speech service.'}


def validate_payload(payload) -> tuple[bytes, str]:
    if not isinstance(payload, dict) or set(payload) - {'audio', 'language'}:
        raise SpeechError(400, 'invalid_request', 'Send an audio recording and a supported language.')
    encoded, language = payload.get('audio'), payload.get('language', 'auto')
    if not isinstance(encoded, str) or not isinstance(language, str) or language not in LANGUAGES:
        raise SpeechError(400, 'invalid_request', 'Choose English, Hindi, Tamil, or automatic language detection.')
    if len(encoded) > (MAX_WAV_BYTES * 4 // 3 + 8):
        raise SpeechError(413, 'audio_too_large', 'Keep each recording under 60 seconds.')
    try:
        audio = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raise SpeechError(400, 'invalid_audio', 'The recording could not be decoded. Record again.') from None
    if len(audio) > MAX_WAV_BYTES:
        raise SpeechError(413, 'audio_too_large', 'Keep each recording under 60 seconds.')
    try:
        with wave.open(io.BytesIO(audio), 'rb') as recording:
            if recording.getnchannels() != 1 or recording.getsampwidth() != 2 or recording.getframerate() != 16000 or recording.getcomptype() != 'NONE':
                raise SpeechError(400, 'invalid_audio_format', 'Record 16 kHz mono 16-bit PCM WAV audio.')
            frames = recording.getnframes()
            duration = frames / 16000
            if duration < MIN_SECONDS or duration > MAX_SECONDS:
                raise SpeechError(400, 'invalid_duration', 'Speak for between 0.2 and 60 seconds, then stop recording.')
            raw = recording.readframes(frames)
            if len(raw) != frames * 2:
                raise SpeechError(400, 'incomplete_audio', 'The recording was incomplete. Please record again.')
    except (wave.Error, EOFError, ValueError):
        raise SpeechError(400, 'invalid_audio', 'The recording is not a readable WAV file. Please record again.') from None
    samples = array('h')
    samples.frombytes(raw)
    if sys.byteorder != 'little':
        samples.byteswap()
    rms = math.sqrt(sum(sample * sample for sample in samples) / len(samples))
    if rms < 45:
        raise SpeechError(422, 'no_speech', 'No audible speech was detected. Check your microphone and speak a little closer.')
    return audio, language


def get_local_model(settings: Settings):
    global _MODEL, _MODEL_PATH, _LOCAL_LOAD_FAILED
    if _MODEL is not None and _MODEL_PATH == settings.model_dir:
        return _MODEL
    if not local_dependencies_available() or not model_cached(settings.model_dir):
        raise SpeechError(503, 'local_not_ready', 'Local speech needs its dependencies and downloaded model. Start the speech setup first.')
    try:
        from faster_whisper import WhisperModel
        # Only the explicit local folder is read; a request cannot trigger a download.
        _MODEL = WhisperModel(str(settings.model_dir), device='cpu', compute_type='int8', local_files_only=True)
        _MODEL_PATH = settings.model_dir
        _LOCAL_LOAD_FAILED = False
        return _MODEL
    except Exception:
        _LOCAL_LOAD_FAILED = True
        raise SpeechError(503, 'local_model_failed', 'The local speech model could not start. Restart the speech service after checking its setup.') from None


def transcribe_local(audio: bytes, language: str, settings: Settings) -> dict:
    with _MODEL_LOCK:
        model = get_local_model(settings)
        try:
            import numpy as np
            # The request has already been validated as mono 16 kHz PCM. Decode
            # directly to samples to avoid a second container decode through PyAV.
            with wave.open(io.BytesIO(audio), 'rb') as recording:
                samples = np.frombuffer(recording.readframes(recording.getnframes()), dtype='<i2').astype(np.float32) / 32768.0
            segments, info = model.transcribe(samples, language=None if language == 'auto' else language, beam_size=5, vad_filter=True, condition_on_previous_text=False)
            text = ' '.join(segment.text.strip() for segment in segments).strip()
            detected = info.language
        except Exception:
            raise SpeechError(502, 'local_transcription_failed', 'Local speech could not transcribe this recording. Please try again.') from None
    if not text:
        raise SpeechError(422, 'no_speech', 'No clear speech was found. Please try again in a quieter place.')
    return {'text': text, 'provider': 'local', 'language': detected}


def transcribe_wispr(audio: bytes, language: str, settings: Settings) -> dict:
    if not settings.wispr_key:
        raise SpeechError(503, 'wispr_not_configured', 'Wispr requires an approved developer API key. Choose local speech or use the Flow desktop shortcut.')
    body = {'audio': base64.b64encode(audio).decode('ascii'), 'context': {'app': {'name': 'Saaf Hisaab', 'type': 'other'}, 'dictionary_context': ['Meena', 'Sharma', 'Iyer', 'Khan']}}
    if language != 'auto':
        body['language'] = [language]
    request = Request(WISPR_ENDPOINT, data=json.dumps(body).encode('utf-8'), headers={'Authorization': f'Bearer {settings.wispr_key}', 'Content-Type': 'application/json'}, method='POST')
    try:
        with urlopen(request, timeout=40) as response:
            result = json.loads(response.read(1024 * 1024))
    except HTTPError as error:
        if error.code in (401, 403):
            raise SpeechError(503, 'wispr_access_denied', 'Wispr did not accept API access. Check developer approval and the API key; Flow Pro alone is not sufficient.') from None
        if error.code == 429:
            raise SpeechError(429, 'wispr_busy', 'Wispr is temporarily rate-limited. Wait a moment and try again.') from None
        raise SpeechError(502, 'wispr_unavailable', 'Wispr could not complete this request. Try again later.') from None
    except (socket.timeout, TimeoutError):
        raise SpeechError(504, 'speech_timeout', 'Speech transcription timed out. Try a shorter recording.') from None
    except (URLError, OSError, ValueError):
        raise SpeechError(502, 'wispr_unavailable', 'Wispr could not be reached or returned an unreadable response. Please try again.') from None
    if not isinstance(result, dict) or not isinstance(result.get('text'), str):
        raise SpeechError(502, 'invalid_response', 'Wispr returned an unreadable transcription. Please try again.')
    text = result['text'].strip()
    if not text:
        raise SpeechError(422, 'no_speech', 'No clear speech was found. Please try again.')
    return {'text': text[:10000], 'provider': 'wispr', 'language': result.get('detected_language', language)}


def transcribe(audio: bytes, language: str, settings: Settings) -> dict:
    if settings.provider == 'wispr':
        return transcribe_wispr(audio, language, settings)
    if settings.provider == 'local':
        return transcribe_local(audio, language, settings)
    raise SpeechError(503, 'invalid_provider', 'Choose local or wispr as the speech provider.')


class ThreadingHTTPServer(NativeHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        # Avoid dumping request context or recordings into the terminal on disconnect.
        pass


def make_handler(settings: Settings):
    class Handler(BaseHTTPRequestHandler):
        server_version = 'SaafHisaabSpeech'
        sys_version = ''

        def log_message(self, format, *args):
            pass

        def _check_origin(self):
            host = self.headers.get('Host', '')
            allowed_hosts = {f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}'}
            if host not in allowed_hosts:
                raise SpeechError(403, 'forbidden_host', 'This speech service is available only on this computer.')
            origin = self.headers.get('Origin')
            if origin and origin not in ALLOWED_ORIGINS:
                raise SpeechError(403, 'forbidden_origin', 'Open Saaf Hisaab from its local app address to use speech.')

        def _send(self, status, value):
            body = json.dumps(value, ensure_ascii=False).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            origin = self.headers.get('Origin')
            if origin in ALLOWED_ORIGINS:
                self.send_header('Access-Control-Allow-Origin', origin)
                self.send_header('Vary', 'Origin')
                self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
                self.send_header('Access-Control-Allow-Headers', 'Content-Type')
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _error(self, error):
            self.close_connection = True
            self._send(error.status, {'error': error.code, 'message': error.message})

        def do_OPTIONS(self):
            try:
                self._check_origin()
                self._send(200, {'ok': True})
            except SpeechError as error:
                self._error(error)

        def do_GET(self):
            try:
                self._check_origin()
                if self.path != '/api/speech/status':
                    raise SpeechError(404, 'not_found', 'Speech endpoint not found.')
                self._send(200, provider_status(settings))
            except SpeechError as error:
                self._error(error)

        def do_POST(self):
            try:
                self._check_origin()
                if self.path != '/api/speech/transcribe':
                    raise SpeechError(404, 'not_found', 'Speech endpoint not found.')
                if self.headers.get('Content-Type', '').split(';')[0].strip().lower() != 'application/json':
                    raise SpeechError(415, 'invalid_content_type', 'Send the recording as JSON.')
                try:
                    length = int(self.headers.get('Content-Length', '0'))
                except ValueError:
                    raise SpeechError(400, 'invalid_length', 'The recording request is incomplete.') from None
                if length <= 0:
                    raise SpeechError(400, 'empty_request', 'Record a short update first.')
                if length > MAX_BODY_BYTES:
                    raise SpeechError(413, 'request_too_large', 'Keep each recording under 60 seconds.')
                self.connection.settimeout(10)
                try:
                    raw = self.rfile.read(length)
                    if len(raw) != length:
                        raise SpeechError(400, 'incomplete_request', 'The recording request was incomplete. Try again.')
                    value = json.loads(raw)
                except (ValueError, UnicodeError):
                    raise SpeechError(400, 'invalid_json', 'The recording request could not be read.') from None
                audio, language = validate_payload(value)
                if not _REQUEST_SLOTS.acquire(blocking=False):
                    raise SpeechError(429, 'speech_busy', 'Another recording is being processed. Wait a moment and try again.')
                try:
                    self._send(200, transcribe(audio, language, settings))
                finally:
                    _REQUEST_SLOTS.release()
            except SpeechError as error:
                self._error(error)
            except (socket.timeout, TimeoutError):
                self._error(SpeechError(408, 'request_timeout', 'The recording upload timed out. Try again.'))
            except Exception:
                self._error(SpeechError(500, 'speech_error', 'Speech could not complete this recording. Please try again.'))

    return Handler


def main() -> None:
    settings = Settings.from_env()
    server = ThreadingHTTPServer(('127.0.0.1', 8787), make_handler(settings))
    if settings.provider == 'local' and provider_status(settings)['ready']:
        def warm_model():
            try:
                with _MODEL_LOCK:
                    get_local_model(settings)
            except SpeechError:
                # GET status exposes a safe setup error if warm-up fails.
                pass
        threading.Thread(target=warm_model, daemon=True, name='local-speech-warmup').start()
    print('Saaf Hisaab speech service listening on http://127.0.0.1:8787 (recordings are not logged).', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
